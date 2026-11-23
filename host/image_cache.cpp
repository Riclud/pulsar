#include "image_cache.h"

#include <QDebug>
#include <QDir>
#include <QFileInfo>
#include <QImageReader>
#include <QMutexLocker>
#include <QObject>
#include <QPointer>
#include <QQmlContext>
#include <QQuickAsyncImageProvider>
#include <QQuickImageProvider>
#include <QRunnable>
#include <QThread>
#include <QThreadPool>

#include <algorithm>
#include <chrono>
#include <memory>

namespace pulsar {

namespace {

constexpr qint64 defaultBudgetMB = 256;

const QString asyncProvider = QStringLiteral("pulsar-file");
const QString hitProvider = QStringLiteral("pulsar-file-hit");

qint64 nowMS()
{
    using namespace std::chrono;

    return duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count();
}

bool debugging()
{
    static const bool enabled = qEnvironmentVariableIsSet("PULSAR_DEBUG");

    return enabled;
}

qint64 budgetFromEnv()
{
    bool ok = false;
    const qint64 megabytes = qEnvironmentVariableIntValue("PULSAR_IMAGE_CACHE_MB", &ok);

    return (ok && megabytes >= 0 ? megabytes : defaultBudgetMB) * 1024 * 1024;
}

QSize normalized(const QSize &requested)
{
    return QSize(std::max(requested.width(), 0), std::max(requested.height(), 0));
}

QString keyOf(const QString &path, const QSize &requested)
{
    const QSize size = normalized(requested);

    return path + QLatin1Char('\n') + QString::number(size.width()) + QLatin1Char('x') + QString::number(size.height());
}

// The path rides in the URL percent-encoded, so "?", "#" and "%" in a name survive.
QString pathOfID(const QString &id)
{
    return QUrl::fromPercentEncoding(id.toUtf8());
}

// Vector images scale from their source at any size; the plain Image already does that well.
bool isRaster(const QString &path)
{
    const QString suffix = QFileInfo(path).suffix().toLower();

    return suffix != QLatin1String("svg") && suffix != QLatin1String("svgz");
}

QString localPath(const QString &src)
{
    const QUrl url(src);

    if (url.scheme() == QLatin1String("file"))
        return url.toLocalFile();

    if (url.scheme().isEmpty() && QDir::isAbsolutePath(src))
        return src;

    return QString();
}

ImageCache::Entry decode(const QString &path, const QSize &requested)
{
    QImageReader reader(path);

    // Qt's own loader applies EXIF orientation to files too, so the provider must match it.
    reader.setAutoTransform(true);

    const QSize natural = reader.size();
    const QSize wanted = normalized(requested);
    const bool scales = natural.isValid() && (wanted.width() > 0 || wanted.height() > 0);

    if (scales) {
        const QSize box(wanted.width() > 0 ? wanted.width() : natural.width(),
                        wanted.height() > 0 ? wanted.height() : natural.height());
        const QSize fitted = natural.scaled(box, Qt::KeepAspectRatio);

        // Never upscale: the same rule as the plain Image.
        if (fitted.width() < natural.width() || fitted.height() < natural.height())
            reader.setScaledSize(fitted);
    }

    ImageCache::Entry entry;

    entry.image = reader.read();
    entry.original = natural;

    return entry;
}

class Response : public QQuickImageResponse {
public:
    explicit Response(std::shared_ptr<std::atomic<bool>> cancelled)
        : cancelled_(std::move(cancelled))
    {
    }

    void finish(const QImage &image, const QString &error)
    {
        image_ = image;
        error_ = error;

        finished();
    }

    QQuickTextureFactory *textureFactory() const override { return QQuickTextureFactory::textureFactoryForImage(image_); }
    QString errorString() const override { return error_; }
    void cancel() override { cancelled_->store(true); }

private:
    QImage image_;
    QString error_;
    std::shared_ptr<std::atomic<bool>> cancelled_;
};

class Job : public QRunnable {
public:
    Job(QPointer<Response> response, std::shared_ptr<std::atomic<bool>> cancelled, QString path, QSize requested)
        : response_(std::move(response))
        , cancelled_(std::move(cancelled))
        , path_(std::move(path))
        , requested_(requested)
    {
    }

    void run() override
    {
        // Scrolled away before its turn: nothing shows it any more, so skip the read.
        if (cancelled_->load())
            return finish(QImage(), QStringLiteral("cancelled"));

        const ImageCache::Entry entry = ImageCache::instance().load(path_, requested_);

        finish(entry.image, entry.image.isNull() ? QStringLiteral("cannot read ") + path_ : QString());
    }

private:
    void finish(const QImage &image, const QString &error)
    {
        QPointer<Response> response = response_;

        // Queued on the app: the response may be gone by then, and QPointer says so on the GUI thread.
        QMetaObject::invokeMethod(
            qApp, [response, image, error]() {
                if (response)
                    response->finish(image, error);
            },
            Qt::QueuedConnection);
    }

    QPointer<Response> response_;
    std::shared_ptr<std::atomic<bool>> cancelled_;
    QString path_;
    QSize requested_;
};

class AsyncProvider : public QQuickAsyncImageProvider {
public:
    AsyncProvider()
    {
        // Two readers: one keeps a slow disk busy, more only make it seek between files.
        pool_.setMaxThreadCount(2);
    }

    QQuickImageResponse *requestImageResponse(const QString &id, const QSize &requestedSize) override
    {
        auto cancelled = std::make_shared<std::atomic<bool>>(false);
        auto *response = new Response(cancelled);

        pool_.start(new Job(response, cancelled, pathOfID(id), requestedSize));

        return response;
    }

private:
    QThreadPool pool_;
};

// Answers on the calling thread: Image asks it synchronously (asynchronous: false), so it is Ready at once.
class HitProvider : public QQuickImageProvider {
public:
    HitProvider()
        : QQuickImageProvider(QQuickImageProvider::Image)
    {
    }

    QImage requestImage(const QString &id, QSize *size, const QSize &requestedSize) override
    {
        const QString path = pathOfID(id);

        // Memory only: no stat on the GUI thread. If the entry was evicted since imageSource looked, decode here.
        ImageCache::Entry entry = ImageCache::instance().peek(path, requestedSize);

        if (entry.image.isNull())
            entry = ImageCache::instance().load(path, requestedSize);

        if (size)
            *size = entry.original.isValid() ? entry.original : entry.image.size();

        return entry.image;
    }
};

class Helper : public QObject {
    Q_OBJECT

public:
    using QObject::QObject;

    // What PulsarView.qml puts into Image.source for a src.
    // A string, so a relative src that is left alone still resolves against the window's URL.
    Q_INVOKABLE QString source(const QString &src, int side) const
    {
        const QUrl url = imageSource(src, QSize(side, side));

        return url.scheme() == QLatin1String("image") ? url.toString() : src;
    }

    Q_INVOKABLE bool hit(const QString &src) const
    {
        return QUrl(src).host() == hitProvider;
    }
};

} // namespace

ImageCache &ImageCache::instance()
{
    static ImageCache cache;

    return cache;
}

ImageCache::ImageCache()
    : budget_(budgetFromEnv())
{
    // One slow, low-priority reader: freshness checks must never compete with decoding or the UI.
    revalidator_.setMaxThreadCount(1);
    revalidator_.setThreadPriority(QThread::LowPriority);
}

bool ImageCache::enabled() const
{
    QMutexLocker locker(&lock_);

    return budget_ > 0;
}

qint64 ImageCache::used() const
{
    QMutexLocker locker(&lock_);

    return used_;
}

quint64 ImageCache::decodes() const
{
    return decodes_.load();
}

void ImageCache::configure(qint64 budgetBytes)
{
    QMutexLocker locker(&lock_);

    budget_ = budgetBytes;
    used_ = 0;
    slots_.clear();
    index_.clear();
    checked_.clear();
}

ImageCache::Entry ImageCache::find(const QString &key, const Stamp &stamp)
{
    QMutexLocker locker(&lock_);
    const auto found = index_.find(key);

    if (found == index_.end())
        return {};

    if (found->second->stamp != stamp) {
        // The file changed on disk since it was decoded.
        erase(found->second);

        return {};
    }

    slots_.splice(slots_.begin(), slots_, found->second);

    return slots_.front().entry;
}

void ImageCache::insert(const QString &key, const Stamp &stamp, const Entry &entry)
{
    const qint64 cost = entry.image.sizeInBytes();

    QMutexLocker locker(&lock_);

    if (cost > budget_)
        return;

    const auto old = index_.find(key);

    if (old != index_.end())
        erase(old->second);

    slots_.push_front({ key, stamp, entry, cost });
    index_[key] = slots_.begin();
    checked_[key] = nowMS();
    used_ += cost;

    while (used_ > budget_ && slots_.size() > 1)
        erase(std::prev(slots_.end()));
}

// The caller holds lock_.
void ImageCache::erase(std::list<Slot>::iterator slot)
{
    used_ -= slot->cost;
    index_.erase(slot->key);
    checked_.erase(slot->key);
    slots_.erase(slot);
}

bool ImageCache::contains(const QString &path, const QSize &requested)
{
    return !peek(path, requested).image.isNull();
}

ImageCache::Entry ImageCache::peek(const QString &path, const QSize &requested)
{
    const QString key = keyOf(path, requested);
    Entry entry;
    bool stale = false;

    {
        QMutexLocker locker(&lock_);
        const auto found = index_.find(key);

        if (budget_ <= 0 || found == index_.end())
            return {};

        slots_.splice(slots_.begin(), slots_, found->second);
        entry = found->second->entry;

        qint64 &checked = checked_[key];
        const qint64 now = nowMS();

        stale = now - checked >= revalidateInterval_;

        if (stale)
            checked = now;
    }

    if (stale)
        revalidate(key, path);

    return entry;
}

void ImageCache::revalidate(const QString &key, const QString &path)
{
    revalidator_.start(QRunnable::create([this, key, path]() {
        const QFileInfo info(path);
        const bool exists = info.exists();
        const Stamp stamp = { info.lastModified().toMSecsSinceEpoch(), info.size() };

        stats_++;

        QMutexLocker locker(&lock_);
        const auto found = index_.find(key);

        if (found == index_.end())
            return;

        if (exists && found->second->stamp == stamp)
            return;

        erase(found->second);
    }));
}

quint64 ImageCache::stats() const
{
    return stats_.load();
}

void ImageCache::waitForRevalidation()
{
    revalidator_.waitForDone();
}

void ImageCache::setRevalidateInterval(int milliseconds)
{
    QMutexLocker locker(&lock_);

    revalidateInterval_ = milliseconds;
}

ImageCache::Entry ImageCache::load(const QString &path, const QSize &requested)
{
    if (!enabled()) {
        decodes_++;

        return decode(path, requested);
    }

    const QFileInfo info(path);
    const QString key = keyOf(path, requested);
    const Stamp stamp = { info.lastModified().toMSecsSinceEpoch(), info.size() };

    stats_++;

    Entry entry = find(key, stamp);

    if (!entry.image.isNull()) {
        if (debugging())
            qInfo().noquote() << "PulsarView image-cache hit" << path;

        return entry;
    }

    entry = decode(path, requested);
    decodes_++;

    if (debugging())
        qInfo().noquote() << "PulsarView image-cache decode" << path << "decodes=" << decodes_.load();

    if (!entry.image.isNull())
        insert(key, stamp, entry);

    return entry;
}

QUrl imageSource(const QString &src, const QSize &requested)
{
    ImageCache &cache = ImageCache::instance();
    const QString path = localPath(src);

    if (!cache.enabled() || path.isEmpty() || !isRaster(path))
        return QUrl(src);

    // No stat here (this runs on the GUI thread): a missing file fails in the provider and the Image reports Error.
    const QString provider = cache.contains(path, requested) ? hitProvider : asyncProvider;

    return QUrl(QStringLiteral("image://") + provider + QLatin1Char('/') + QString::fromLatin1(QUrl::toPercentEncoding(path)));
}

void installImageCache(QQmlEngine *engine)
{
    if (!engine || engine->imageProvider(asyncProvider))
        return;

    engine->addImageProvider(asyncProvider, new AsyncProvider);
    engine->addImageProvider(hitProvider, new HitProvider);
    engine->rootContext()->setContextProperty(QStringLiteral("PulsarImages"), new Helper(engine));
}

} // namespace pulsar

#include "image_cache.moc"
