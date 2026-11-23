#include "file_dialog.h"
#include "portal_dialog.h"

#include <QDir>
#include <QFileDialog>
#include <QList>
#include <QStandardPaths>
#include <QStorageInfo>
#include <QUrl>

namespace pulsar::filedialog {

namespace {

#ifdef Q_OS_LINUX

bool isPseudoVolume(const QStorageInfo &volume)
{
    const QString root = volume.rootPath();

    static const QList<QByteArray> pseudoTypes = {"tmpfs", "overlay", "squashfs", "devtmpfs", "ramfs"};
    static const QStringList exactOrChild = {"/proc", "/sys", "/run/user", "/snap", "/var/lib/snapd"};
    static const QStringList anyPrefix = {"/boot", "/efi"};

    if (pseudoTypes.contains(volume.fileSystemType()) || root.contains(QLatin1String("/snap/")))
        return true;

    for (const QString &prefix : anyPrefix) {
        if (root.startsWith(prefix))
            return true;
    }

    for (const QString &prefix : exactOrChild) {
        if (root == prefix || root.startsWith(prefix + QLatin1Char('/')))
            return true;
    }

    return false;
}

QList<QUrl> sidebarUrls()
{
    QList<QUrl> urls;

    const auto add = [&urls](const QString &path) {
        const QUrl url = QUrl::fromLocalFile(path);

        if (!urls.contains(url))
            urls.append(url);
    };

    add(QDir::homePath());

    for (const auto location : {QStandardPaths::DesktopLocation, QStandardPaths::DownloadLocation,
                                QStandardPaths::PicturesLocation, QStandardPaths::MoviesLocation}) {
        const QString path = QStandardPaths::writableLocation(location);

        if (!path.isEmpty() && QDir(path).exists())
            add(path);
    }

    for (const QStorageInfo &volume : QStorageInfo::mountedVolumes()) {
        if (!volume.isValid() || !volume.isReady() || isPseudoVolume(volume))
            continue;

        add(volume.rootPath());
    }

    return urls;
}

#endif

QStringList qtPick(QFileDialog::FileMode mode, const QString &title, const QString &filter, const QString &dir,
                   bool save)
{
    QFileDialog dialog(nullptr, title, dir, filter);

    dialog.setFileMode(mode);

#ifdef Q_OS_LINUX
    // KIO-backed native dialogs open empty outside Plasma (QT_QPA_PLATFORMTHEME=kde).
    dialog.setOption(QFileDialog::DontUseNativeDialog, true);
    dialog.setSidebarUrls(sidebarUrls());
#endif

    if (save)
        dialog.setAcceptMode(QFileDialog::AcceptSave);

    if (mode == QFileDialog::Directory)
        dialog.setOption(QFileDialog::ShowDirsOnly, true);

    if (dialog.exec() != QDialog::Accepted)
        return {};

    return dialog.selectedFiles();
}

QString first(const QStringList &paths)
{
    return paths.isEmpty() ? QString() : paths.first();
}

QStringList pick(portal::Kind kind, QFileDialog::FileMode mode, const QString &title, const QString &filter,
                 const QString &dir)
{
    QStringList paths;

    if (portal::pick(kind, title, filter, dir, paths))
        return paths;

    return qtPick(mode, title, filter, dir, kind == portal::Kind::SaveFile);
}

}

QString openFile(const QString &title, const QString &filter, const QString &dir)
{
    return first(pick(portal::Kind::OpenFile, QFileDialog::ExistingFile, title, filter, dir));
}

QStringList openFiles(const QString &title, const QString &filter, const QString &dir)
{
    return pick(portal::Kind::OpenFiles, QFileDialog::ExistingFiles, title, filter, dir);
}

QString openDirectory(const QString &title, const QString &dir)
{
    return first(pick(portal::Kind::OpenDirectory, QFileDialog::Directory, title, QString(), dir));
}

QString saveFile(const QString &title, const QString &filter, const QString &dir)
{
    return first(pick(portal::Kind::SaveFile, QFileDialog::AnyFile, title, filter, dir));
}

}
