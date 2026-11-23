#pragma once

#include <QString>
#include <QStringList>

namespace pulsar::portal {

enum class Kind { OpenFile, OpenFiles, OpenDirectory, SaveFile };

// True when the desktop portal FileChooser should be used: Linux, a real
// platform plugin, the service reachable, and not disabled by PULSAR_FILE_DIALOG.
bool enabled();

// FileChooser interface version, or 0 when the portal is unreachable. Cached.
uint version();

// Returns false when the portal could not answer (caller falls back to Qt).
// True means the user decided; `paths` stays empty on cancel.
bool pick(Kind kind, const QString &title, const QString &filter, const QString &dir, QStringList &paths);

// Handle path of the request in flight (empty otherwise); lets tests close it.
QString activeRequestPath();

}
