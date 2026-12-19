// Checks the in-memory image cache and its providers. `image_cache_test off` runs with
// PULSAR_IMAGE_CACHE_MB=0 and only checks that the cache is bypassed.
#include "image_cache.h"

#include <QDir>
#include <QFile>
#include <QGuiApplication>
#include <QImage>
#include <QImageWriter>
#include <QQmlComponent>
#include <QQmlEngine>
#include <QQuickItem>
#include <QQuickWindow>
#include <QTemporaryDir>
#include <QTest>

#include <cstdio>
#include <cstdlib>

using pulsar::ImageCache;

namespace {

int failures = 0;

void check(bool ok, const char *what)
{
    std::printf("%s %s\n", ok ? "ok  " : "FAIL", what);

    if (!ok)
        failures++;
}

QString makeImage(const QDir &dir, const QString &name, const QColor &color, QSize size = QSize(200, 100))
{
    const QString path = dir.filePath(name);
    QImage image(size, QImage::Format_RGB32);

    image.fill(color);
    image.save(path);

    return path;
}

QQuickItem *makeImageItem(QQmlEngine &engine, QQuickWindow &window, bool asynchronous, const QUrl &source)
{
    QQmlComponent component(&engine);

    component.setData("import QtQuick; Image {}", QUrl());

    auto *item = qobject_cast<QQuickItem *>(component.create());

    item->setParentItem(window.contentItem());
    item->setProperty("asynchronous", asynchronous);
    item->setProperty("sourceSize", QSize(64, 64));
    item->setProperty("source", source);

    return item;
}

bool waitReady(QQuickItem *item)
{
    for (int waited = 0; item->property("status").toInt() == 2 && waited < 3000; waited += 20)
        QTest::qWait(20);

    return item->property("status").toInt() == 1;
}

void testDisabled(const QDir &dir)
{
    ImageCache &cache = ImageCache::instance();
    const QString path = makeImage(dir, "a.png", Qt::red);

    check(!cache.enabled(), "PULSAR_IMAGE_CACHE_MB=0 turns the cache off");
    check(pulsar::imageSource(QUrl::fromLocalFile(path).toString(), QSize(64, 64)) == QUrl::fromLocalFile(path), "disabled: source untouched");

    cache.load(path, QSize(64, 64));
    cache.load(path, QSize(64, 64));

    check(cache.decodes() == 2 && cache.used() == 0, "disabled: every load decodes, nothing is held");
}

void testCache(const QDir &dir)
{
    ImageCache &cache = ImageCache::instance();
    const QSize size(64, 64);
    const QString path = makeImage(dir, "a.png", Qt::red);

    check(cache.enabled(), "enabled by default");

    cache.load(path, size);
    cache.load(path, size);

    check(cache.decodes() == 1, "second load comes from the cache");
    cache.setRevalidateInterval(60 * 60 * 1000);
    check(cache.contains(path, size) && !cache.contains(path, QSize(32, 32)), "key includes the requested size");
    check(cache.load(path, size).image.width() == 64 && cache.load(path, size).original == QSize(200, 100), "scaled to the request, original size kept");

    // The same size and a later modification time: a rewritten file is read again.
    QImage changed(QSize(200, 100), QImage::Format_RGB32);

    changed.fill(Qt::blue);
    changed.save(path);

    QFile file(path);

    file.open(QIODevice::ReadWrite);
    file.setFileTime(QDateTime::currentDateTime().addSecs(60), QFileDevice::FileModificationTime);
    file.close();

    const quint64 before = cache.decodes();
    const QImage fresh = cache.load(path, size).image;

    check(cache.decodes() == before + 1 && fresh.pixelColor(1, 1) == QColor(Qt::blue), "changed file is decoded again");

    // Budget: room for two 64 x 32 images (8 KB each), the third pushes the oldest out.
    cache.configure(20 * 1024);

    const QString one = makeImage(dir, "1.png", Qt::red, QSize(64, 32));
    const QString two = makeImage(dir, "2.png", Qt::green, QSize(64, 32));
    const QString three = makeImage(dir, "3.png", Qt::blue, QSize(64, 32));

    cache.load(one, QSize());
    cache.load(two, QSize());
    cache.load(one, QSize());
    cache.load(three, QSize());

    check(cache.used() <= 20 * 1024, "budget is respected");
    check(cache.contains(one, QSize()) && cache.contains(three, QSize()) && !cache.contains(two, QSize()), "least recently used goes first");

    cache.configure(256 * 1024 * 1024);
}

void testNoStat(const QDir &dir)
{
    ImageCache &cache = ImageCache::instance();
    const QSize size(64, 64);

    cache.configure(256 * 1024 * 1024);
    cache.setRevalidateInterval(60 * 60 * 1000);

    // A directory that does not exist: deciding the provider must not touch the disk or fail.
    const QString ghost = dir.filePath("no/such/dir/ghost.png");
    const quint64 statsBefore = cache.stats();
    const QUrl miss = pulsar::imageSource(ghost, size);

    check(miss.host() == QLatin1String("pulsar-file"), "missing file still goes to the async provider");
    check(cache.stats() == statsBefore, "imageSource on a miss does no stat");

    const QString path = makeImage(dir, "nostat.png", Qt::red);

    cache.load(path, size);

    const quint64 afterLoad = cache.stats();
    const quint64 decodes = cache.decodes();

    check(pulsar::imageSource(path, size).host() == QLatin1String("pulsar-file-hit"), "held file is a hit");
    check(!cache.peek(path, size).image.isNull(), "peek serves the held image");

    cache.waitForRevalidation();

    check(cache.stats() == afterLoad && cache.decodes() == decodes, "a hit does no stat and no decode on the calling thread");

    // Missing file: the Image ends in Error, nothing crashes.
    QQmlEngine engine;
    QQuickWindow window;

    pulsar::installImageCache(&engine);

    QQuickItem *missing = makeImageItem(engine, window, true, miss);

    for (int waited = 0; missing->property("status").toInt() == 2 && waited < 3000; waited += 20)
        QTest::qWait(20);

    check(missing->property("status").toInt() == 3, "missing file gives Image.Error");
}

void testRevalidation(const QDir &dir)
{
    ImageCache &cache = ImageCache::instance();
    const QSize size(64, 64);
    const QString path = makeImage(dir, "stale.png", Qt::red);

    cache.configure(256 * 1024 * 1024);
    cache.setRevalidateInterval(0);
    cache.load(path, size);

    // Unchanged file: the revalidation stats it and keeps the entry.
    const quint64 statsBefore = cache.stats();

    check(cache.contains(path, size), "hit before the rewrite");
    cache.waitForRevalidation();
    check(cache.stats() == statsBefore + 1 && cache.contains(path, size), "revalidation stats the file and keeps an unchanged entry");
    cache.waitForRevalidation();

    QImage changed(QSize(300, 150), QImage::Format_RGB32);

    changed.fill(Qt::blue);
    changed.save(path);

    // The hit is still served from memory; the background check then evicts it.
    check(cache.contains(path, size), "a rewritten file is still a hit until revalidated");
    cache.waitForRevalidation();
    check(!cache.contains(path, size), "revalidation evicts the rewritten file");

    const quint64 before = cache.decodes();
    const QImage fresh = cache.load(path, size).image;

    check(cache.decodes() == before + 1 && fresh.pixelColor(1, 1) == QColor(Qt::blue), "next load decodes the new file");

    // A deleted file is evicted too.
    QFile::remove(path);
    cache.contains(path, size);
    cache.waitForRevalidation();
    check(!cache.contains(path, size), "revalidation evicts a deleted file");

    // Throttle: one stat per key per interval.
    const QString other = makeImage(dir, "throttle.png", Qt::green);

    cache.setRevalidateInterval(60 * 60 * 1000);
    cache.load(other, size);

    const quint64 base = cache.stats();

    for (int i = 0; i < 5; i++)
        cache.contains(other, size);

    cache.waitForRevalidation();
    check(cache.stats() == base, "revalidation is throttled per key");

    cache.setRevalidateInterval(5000);
}

void testItems(const QDir &dir)
{
    ImageCache &cache = ImageCache::instance();
    const QString path = makeImage(dir, "photo.png", Qt::red);
    const QString src = QUrl::fromLocalFile(path).toString();
    const QSize size(64, 64);

    QQmlEngine engine;
    QQuickWindow window;

    pulsar::installImageCache(&engine);

    const QUrl miss = pulsar::imageSource(src, size);

    check(miss.host() == QLatin1String("pulsar-file"), "an uncached file goes to the decoding provider");

    QQuickItem *first = makeImageItem(engine, window, true, miss);

    check(waitReady(first), "first load becomes Ready");

    const QUrl hit = pulsar::imageSource(src, size);

    check(hit.host() == QLatin1String("pulsar-file-hit"), "a cached file goes to the answering provider");

    const quint64 decodes = cache.decodes();
    QQuickItem *second = makeImageItem(engine, window, false, hit);

    check(second->property("status").toInt() == 1, "cache hit is Ready right after setting source");
    check(cache.decodes() == decodes, "cache hit decodes nothing");

    check(pulsar::imageSource("https://example.com/a.png", size) == QUrl("https://example.com/a.png"), "http is left alone");
    check(pulsar::imageSource("qrc:/a.png", size) == QUrl("qrc:/a.png"), "qrc is left alone");

    // A name with characters that mean something in a URL.
    const QString odd = makeImage(dir, "a b#c%20?.png", Qt::green);
    QQuickItem *oddItem = makeImageItem(engine, window, true, pulsar::imageSource(odd, size));

    check(waitReady(oddItem), "path with space, #, % and ? loads");

    // EXIF orientation: the provider must show the picture as the plain Image does.
    const QString turned = dir.filePath("turned.jpg");
    QImageWriter writer(turned);

    writer.setTransformation(QImageIOHandler::TransformationRotate90);
    writer.write(QImage(QSize(200, 100), QImage::Format_RGB32));

    QQuickItem *plain = makeImageItem(engine, window, false, QUrl::fromLocalFile(turned));
    QQuickItem *routed = makeImageItem(engine, window, false, pulsar::imageSource(turned, size));

    for (QQuickItem *item : { plain, routed }) {
        item->setSize(QSizeF(100, 100));
        item->setProperty("fillMode", 1);
    }

    waitReady(plain);
    waitReady(routed);

    const QSizeF want(plain->property("paintedWidth").toReal(), plain->property("paintedHeight").toReal());
    const QSizeF got(routed->property("paintedWidth").toReal(), routed->property("paintedHeight").toReal());

    std::printf("orientation: plain %gx%g routed %gx%g\n", want.width(), want.height(), got.width(), got.height());
    check(want.height() > want.width() && got == want, "EXIF orientation: routed image is drawn as the plain one");
}

} // namespace

int main(int argc, char **argv)
{
    const bool off = argc > 1 && QByteArray(argv[1]) == "off";

    qputenv("QT_QPA_PLATFORM", "offscreen");
    qputenv("QT_QUICK_BACKEND", "software");

    if (off)
        qputenv("PULSAR_IMAGE_CACHE_MB", "0");

    QGuiApplication app(argc, argv);
    QTemporaryDir temp;
    const QDir dir(temp.path());

    if (off) {
        testDisabled(dir);

        return failures == 0 ? 0 : 1;
    }

    testCache(dir);
    testItems(dir);
    testNoStat(dir);
    testRevalidation(dir);

    return failures == 0 ? 0 : 1;
}
