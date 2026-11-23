#include "portal_dialog.h"

#include <QCoreApplication>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QRegularExpression>
#include <QUrl>

#if defined(Q_OS_LINUX) && defined(PULSAR_HAS_DBUS)
#include <QDBusArgument>
#include <QDBusConnection>
#include <QDBusMessage>
#include <QDBusObjectPath>
#include <QDBusPendingCall>
#include <QDBusMetaType>
#include <QDBusPendingReply>
#include <QDBusVariant>
#include <QEventLoop>
#include <QList>
#include <QPair>
#include <QUuid>
#include <QVariantMap>
#endif

namespace pulsar::portal {

#if defined(Q_OS_LINUX) && defined(PULSAR_HAS_DBUS)

namespace {

const QString kService = QStringLiteral("org.freedesktop.portal.Desktop");
const QString kPath = QStringLiteral("/org/freedesktop/portal/desktop");
const QString kChooser = QStringLiteral("org.freedesktop.portal.FileChooser");
const QString kRequest = QStringLiteral("org.freedesktop.portal.Request");

QString gActivePath;

struct Rule
{
    uint kind = 0; // 0 = glob, 1 = mime
    QString pattern;
};

// Portal filter: (name, [(kind, pattern)]).
struct Filter
{
    QString name;
    QList<Rule> rules;
};

}
}

Q_DECLARE_METATYPE(pulsar::portal::Rule)
Q_DECLARE_METATYPE(pulsar::portal::Filter)

namespace pulsar::portal {

namespace {

QDBusArgument &operator<<(QDBusArgument &arg, const Rule &rule)
{
    arg.beginStructure();
    arg << rule.kind << rule.pattern;
    arg.endStructure();

    return arg;
}

const QDBusArgument &operator>>(const QDBusArgument &arg, Rule &)
{
    return arg;
}

QDBusArgument &operator<<(QDBusArgument &arg, const Filter &filter)
{
    arg.beginStructure();
    arg << filter.name << filter.rules;
    arg.endStructure();

    return arg;
}

const QDBusArgument &operator>>(const QDBusArgument &arg, Filter &)
{
    return arg;
}

void registerTypes()
{
    static const bool done = []() {
        qDBusRegisterMetaType<Rule>();
        qDBusRegisterMetaType<QList<Rule>>();
        qDBusRegisterMetaType<Filter>();
        qDBusRegisterMetaType<QList<Filter>>();

        return true;
    }();

    Q_UNUSED(done);
}

class Waiter : public QObject
{
    Q_OBJECT
public:
    uint code = 2;
    QVariantMap results;
    QEventLoop loop;

public Q_SLOTS:
    void onResponse(uint response, const QVariantMap &map)
    {
        code = response;
        results = map;
        loop.quit();
    }
};

QString envMode()
{
    return qEnvironmentVariable("PULSAR_FILE_DIALOG").trimmed().toLower();
}

// "Images (*.png *.jpg);;All files (*)" -> portal filters. Entries without a
// parenthesised glob list are dropped.
QList<Filter> parseFilters(const QString &filter)
{
    static const QRegularExpression entry(QStringLiteral(R"(^\s*(.*?)\s*\(([^)]*)\)\s*$)"));

    QList<Filter> out;

    for (const QString &part : filter.split(QStringLiteral(";;"), Qt::SkipEmptyParts)) {
        const QRegularExpressionMatch match = entry.match(part);

        if (!match.hasMatch())
            continue;

        Filter item;
        item.name = match.captured(1).isEmpty() ? match.captured(2) : match.captured(1);

        for (const QString &glob : match.captured(2).split(QRegularExpression(QStringLiteral("[\\s,;]+")),
                                                           Qt::SkipEmptyParts))
            item.rules.append({0u, glob});

        if (!item.rules.isEmpty())
            out.append(item);
    }

    return out;
}

QByteArray bytes(const QString &text)
{
    QByteArray out = QFile::encodeName(text);
    out.append('\0');

    return out;
}

QString senderToken(const QString &baseService)
{
    QString token = baseService;

    token.remove(QLatin1Char(':'));
    token.replace(QLatin1Char('.'), QLatin1Char('_'));

    return token;
}

QVariantMap buildOptions(Kind kind, const QString &token, const QString &filter, const QString &dir)
{
    QVariantMap options;
    options.insert(QStringLiteral("handle_token"), token);
    options.insert(QStringLiteral("modal"), true);

    if (kind == Kind::OpenFiles)
        options.insert(QStringLiteral("multiple"), true);

    if (kind == Kind::OpenDirectory)
        options.insert(QStringLiteral("directory"), true);

    if (kind == Kind::OpenFile || kind == Kind::OpenFiles || kind == Kind::SaveFile) {
        const QList<Filter> filters = parseFilters(filter);

        if (!filters.isEmpty()) {
            registerTypes();
            options.insert(QStringLiteral("filters"), QVariant::fromValue(filters));
        }
    }

    if (dir.isEmpty())
        return options;

    const QFileInfo info(dir);
    const QString folder = info.isDir() ? info.absoluteFilePath() : info.absolutePath();

    if (kind == Kind::SaveFile) {
        options.insert(QStringLiteral("current_folder"), bytes(folder));

        if (!info.isDir() && !info.fileName().isEmpty())
            options.insert(QStringLiteral("current_name"), info.fileName());

        return options;
    }

    // OpenFile only gained current_folder in FileChooser version 4.
    if (version() >= 4 && QFileInfo(folder).isDir())
        options.insert(QStringLiteral("current_folder"), bytes(folder));

    return options;
}

QStringList urisToPaths(const QVariant &uris)
{
    QStringList paths;

    for (const QString &uri : uris.toStringList()) {
        const QUrl url(uri);

        if (url.isLocalFile())
            paths.append(url.toLocalFile());
    }

    return paths;
}

}

uint version()
{
    static const uint cached = []() -> uint {
        QDBusConnection bus = QDBusConnection::sessionBus();

        if (!bus.isConnected())
            return 0;

        QDBusMessage call = QDBusMessage::createMethodCall(kService, kPath,
                                                           QStringLiteral("org.freedesktop.DBus.Properties"),
                                                           QStringLiteral("Get"));
        call << kChooser << QStringLiteral("version");

        const QDBusMessage reply = bus.call(call, QDBus::Block, 1500);

        if (reply.type() != QDBusMessage::ReplyMessage || reply.arguments().isEmpty())
            return 0;

        return reply.arguments().first().value<QDBusVariant>().variant().toUInt();
    }();

    return cached;
}

bool enabled()
{
    static const bool cached = []() {
        const QString mode = envMode();
        const QString platform = QGuiApplication::platformName();

        if (mode == QLatin1String("qt"))
            return false;

        if (platform == QLatin1String("offscreen") || platform == QLatin1String("minimal"))
            return false;

        return version() > 0;
    }();

    return cached;
}

QString activeRequestPath()
{
    return gActivePath;
}

bool pick(Kind kind, const QString &title, const QString &filter, const QString &dir, QStringList &paths)
{
    paths.clear();

    if (!enabled())
        return false;

    QDBusConnection bus = QDBusConnection::sessionBus();
    const QString token = QStringLiteral("pulsar_") + QUuid::createUuid().toString(QUuid::Id128);
    const QString predicted = QStringLiteral("/org/freedesktop/portal/desktop/request/%1/%2")
                                  .arg(senderToken(bus.baseService()), token);

    Waiter waiter;

    // Subscribe before the call: a fast answer would otherwise be missed.
    const bool subscribed = bus.connect(kService, predicted, kRequest, QStringLiteral("Response"), &waiter,
                                        SLOT(onResponse(uint, QVariantMap)));

    if (!subscribed)
        return false;

    QDBusMessage call = QDBusMessage::createMethodCall(kService, kPath, kChooser,
                                                       kind == Kind::SaveFile ? QStringLiteral("SaveFile")
                                                                              : QStringLiteral("OpenFile"));
    call << QString() << title << buildOptions(kind, token, filter, dir);

    QDBusPendingReply<QDBusObjectPath> reply = bus.asyncCall(call);
    reply.waitForFinished();

    if (reply.isError())
        return false;

    const QString handle = reply.value().path();

    // Portals older than 0.9 return a handle that differs from the prediction.
    if (handle != predicted)
        bus.connect(kService, handle, kRequest, QStringLiteral("Response"), &waiter,
                    SLOT(onResponse(uint, QVariantMap)));

    gActivePath = handle;
    waiter.loop.exec();
    gActivePath.clear();

    bus.disconnect(kService, predicted, kRequest, QStringLiteral("Response"), &waiter,
                   SLOT(onResponse(uint, QVariantMap)));

    if (handle != predicted)
        bus.disconnect(kService, handle, kRequest, QStringLiteral("Response"), &waiter,
                       SLOT(onResponse(uint, QVariantMap)));

    // 0 = success, 1 = cancelled, 2 = ended otherwise.
    if (waiter.code == 0)
        paths = urisToPaths(waiter.results.value(QStringLiteral("uris")));

    return waiter.code != 2;
}

#else

uint version()
{
    return 0;
}

bool enabled()
{
    return false;
}

QString activeRequestPath()
{
    return {};
}

bool pick(Kind, const QString &, const QString &, const QString &, QStringList &)
{
    return false;
}

#endif

}

#if defined(Q_OS_LINUX) && defined(PULSAR_HAS_DBUS)
#include "portal_dialog.moc"
#endif
