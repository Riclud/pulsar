import QtQuick
import QtMultimedia

// The Video node. It lives apart from nodes/ because it needs QtMultimedia, which not every build ships:
// PulsarView loads it on first use and falls back to an empty item when it is missing.
Item {
    id: videoRoot

    property var view: null
    property var pulsarMeta: null
    property var nodeData: null
    property url source
    property bool muted: false
    property bool loop: false
    property bool autoplay: false
    // true pauses, false plays, undefined leaves it to autoplay.
    property var paused: undefined
    property string fillMode: "contain"
    property real volume: 1
    property bool ended: false
    property bool released: false
    // Milliseconds; a changed value is a request to jump there. undefined leaves the playhead alone.
    property var seekPosition: undefined
    property real pendingSeek: -1
    property real reportedPosition: -1
    property real reportedDuration: -1

    function log(text) {
        if (view && view.debugging)
            console.log("PulsarView video " + text);
    }

    function wantsPlay() {
        if (source.toString().length === 0 || paused === true)
            return false;

        return paused === false || autoplay;
    }

    function seek() {
        if (released || seekPosition === undefined || isNaN(seekPosition))
            return;

        // A source that is still loading cannot be seeked; the jump waits for it.
        if (!media.seekable) {
            pendingSeek = seekPosition;

            return;
        }

        pendingSeek = -1;
        ended = false;
        media.setPosition(Math.max(0, seekPosition));
        report(true);
        Qt.callLater(sync);
    }

    // Progress goes to the app a few times a second, and at once after a seek or when the length becomes known.
    function report(force) {
        if (released || !view || !nodeData)
            return;

        const position = Math.max(0, media.position);
        const length = Math.max(0, media.duration);

        if (!force && length === reportedDuration && Math.abs(position - reportedPosition) < 200)
            return;

        reportedPosition = position;
        reportedDuration = length;
        view.emitNodeEvent(nodeData, "progress", { position: position, duration: length });
    }

    // Applies what the props ask for; playing again after the end only when asked to again.
    function sync() {
        if (released)
            return;

        if (source.toString().length === 0) {
            media.stop();

            return;
        }

        if (wantsPlay() && !ended) {
            if (media.playbackState !== MediaPlayer.PlayingState)
                media.play();
        } else if (paused === true && media.playbackState === MediaPlayer.PlayingState) {
            media.pause();
        }
    }

    onSeekPositionChanged: seek()
    onSourceChanged: {
        ended = false;
        reportedPosition = -1;
        reportedDuration = -1;
        Qt.callLater(sync);
    }
    onPausedChanged: {
        if (paused === false)
            ended = false;

        Qt.callLater(sync);
    }
    onAutoplayChanged: Qt.callLater(sync)

    Component.onDestruction: {
        // The player must not keep playing after its node is gone, and a queued sync must not start it again.
        released = true;
        log("released " + (media.playbackState === MediaPlayer.PlayingState ? "while playing" : "idle"));
        media.stop();
        media.source = "";
    }

    MediaPlayer {
        id: media

        source: videoRoot.source
        loops: videoRoot.loop ? MediaPlayer.Infinite : 1
        audioOutput: AudioOutput {
            muted: videoRoot.muted
            volume: videoRoot.volume
        }
        videoOutput: output

        onPositionChanged: videoRoot.report(false)
        onDurationChanged: videoRoot.report(false)
        onPlaybackStateChanged: videoRoot.log("state " + playbackState)
        onMediaStatusChanged: {
            videoRoot.log("status " + mediaStatus);

            if (mediaStatus === MediaPlayer.LoadedMedia || mediaStatus === MediaPlayer.BufferedMedia) {
                if (videoRoot.pendingSeek >= 0)
                    videoRoot.seek();

                videoRoot.sync();
                videoRoot.report(false);
            }

            if (mediaStatus === MediaPlayer.EndOfMedia) {
                videoRoot.ended = true;

                if (videoRoot.view)
                    videoRoot.view.emitNodeEvent(videoRoot.nodeData, "ended");
            }
        }
        onErrorOccurred: function (error, errorString) {
            videoRoot.log("error " + errorString);

            if (videoRoot.view)
                videoRoot.view.emitNodeEvent(videoRoot.nodeData, "error", errorString);
        }
    }

    VideoOutput {
        id: output

        anchors.fill: parent
        fillMode: videoRoot.fillMode === "cover" ? VideoOutput.PreserveAspectCrop
                : videoRoot.fillMode === "stretch" ? VideoOutput.Stretch
                : VideoOutput.PreserveAspectFit
    }
}
