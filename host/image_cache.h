#pragma once

#include <QImage>
#include <QMutex>
#include <QQmlEngine>
#include <QSize>
#include <QString>
#include <QThreadPool>
#include <QUrl>

#include <atomic>
#include <list>
#include <unordered_map>

namespace pulsar {

/**
 * Decoded local images, shared by the whole process.
 *
 * Qt's own pixmap cache keeps only about 2 MB of images nobody shows, so a thumbnail that scrolls out of
 * a virtual list is read from disk and decoded again when it comes back. This one keeps them in memory,
 * least recently used first, up to a byte budget (PULSAR_IMAGE_CACHE_MB, 256 by default, 0 turns it off).
 */
class ImageCache {
public:
    struct Entry {
        QImage image;
        QSize original;
    };

    static ImageCache &instance();

    bool enabled() const;

    /**
     * Whether a decoded image is held for this path and size. Memory only, never touches the disk, so it is
     * safe on the GUI thread. A hit may queue a background revalidation, see peek.
     */
    bool contains(const QString &path, const QSize &requested);

    /**
     * The held image, or an empty entry. Memory only, never touches the disk (GUI-thread safe).
     *
     * Freshness is checked afterwards: a hit queues a low-priority stat of the file (coalesced per key, at
     * most once per revalidate interval) and the entry is evicted if the file changed or is gone. The trade-off:
     * a file rewritten in place may show its previous picture until the next time it is shown.
     */
    Entry peek(const QString &path, const QSize &requested);

    /**
     * The cached image, or a decoded one that is cached for next time. Null when the file cannot be read.
     * Stats the file, so it belongs on a worker thread; the GUI thread uses peek.
     */
    Entry load(const QString &path, const QSize &requested);

    qint64 used() const;
    quint64 decodes() const;

    /** How many times the cache stat-ed a file (loads and revalidations); lets tests prove the GUI path is free. */
    quint64 stats() const;

    /** Blocks until the queued revalidations are done. */
    void waitForRevalidation();

    /** Minimum time between two revalidations of one key, 5000 ms by default. */
    void setRevalidateInterval(int milliseconds);

    /** Replaces the byte budget and drops what is held; a budget of 0 turns the cache off. */
    void configure(qint64 budgetBytes);

private:
    struct Stamp {
        qint64 modified = 0;
        qint64 bytes = 0;

        bool operator==(const Stamp &) const = default;
    };

    struct Slot {
        QString key;
        Stamp stamp;
        Entry entry;
        qint64 cost = 0;
    };

    ImageCache();

    Entry find(const QString &key, const Stamp &stamp);
    void erase(std::list<Slot>::iterator slot);
    void revalidate(const QString &key, const QString &path);
    void insert(const QString &key, const Stamp &stamp, const Entry &entry);

    mutable QMutex lock_;
    std::list<Slot> slots_;
    std::unordered_map<QString, std::list<Slot>::iterator> index_;
    qint64 budget_ = 0;
    qint64 used_ = 0;
    std::atomic<quint64> decodes_ = 0;
    std::atomic<quint64> stats_ = 0;

    // When each held key was decoded or last queued for revalidation (steady clock, ms).
    std::unordered_map<QString, qint64> checked_;
    int revalidateInterval_ = 5000;
    QThreadPool revalidator_;
};

/**
 * Where a local file is read from. Decided from memory only, no disk access, so it is safe on the GUI thread:
 * a file whose decoded image is held goes to the provider that answers on the spot, anything else to the
 * one that decodes off the GUI thread (a missing file ends as an Image error there, like Qt's own loader).
 * Other sources come back unchanged. `requested` is the size the Image asks for (its sourceSize).
 */
QUrl imageSource(const QString &src, const QSize &requested);

/** Registers the image providers and the PulsarImages helper that QML reads; safe to call again. */
void installImageCache(QQmlEngine *engine);

} // namespace pulsar
