#pragma once

#include <QString>
#include <QStringList>

// File and folder pickers shared by every host call site. On Linux they go
// through the xdg-desktop-portal FileChooser (the desktop's own picker) and
// fall back to a Qt widget dialog with a sidebar of mounted volumes.
// PULSAR_FILE_DIALOG=portal|qt forces one path. Empty result = cancelled.
namespace pulsar::filedialog {

QString openFile(const QString &title, const QString &filter, const QString &dir);
QStringList openFiles(const QString &title, const QString &filter, const QString &dir);
QString openDirectory(const QString &title, const QString &dir);
QString saveFile(const QString &title, const QString &filter, const QString &dir);

}
