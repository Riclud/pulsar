import QtQuick
import Pulsar.Native

// Rows drawn by the app. Only the rows near the viewport exist; the app is told which rows
// are visible and sends the ones to keep.
Flickable {
    id: rowsFlick

    required property Window view
    property var pulsarMeta: null
    property var nodeData: null
    property real rowHeight: 56
    property int rowCount: 0
    property int firstRow: 0
    // How many rows the app has sent, from firstRow on; the rest of the viewport shows placeholders.
    property int builtRows: 0
    property alias rows: rowsHost
    property int reportedFirst: -1
    property int reportedLast: -1

    // Above this speed (px/s) no rows are asked for: building them mid-fling is what made fast scrolls
    // stall. The placeholders keep the list moving, and the rows come once it slows down.
    readonly property real fastSpeed: 2500
    readonly property bool flying: Math.abs(verticalVelocity) > fastSpeed

    clip: true
    boundsBehavior: Flickable.StopAtBounds
    maximumFlickVelocity: 8000
    contentWidth: width
    contentHeight: rowCount * rowHeight

    Inertia {
        renderer: rowsFlick.view
        flick: rowsFlick
    }

    // A fixed pool, one per row that fits on screen, moved rather than created while scrolling.
    Repeater {
        model: rowsFlick.rowHeight > 0 ? Math.ceil(rowsFlick.height / rowsFlick.rowHeight) + 2 : 0

        delegate: Rectangle {
            readonly property int row: Math.floor(rowsFlick.contentY / rowsFlick.rowHeight) + index

            x: 0
            y: row * rowsFlick.rowHeight + 4
            width: rowsFlick.width
            height: Math.max(0, rowsFlick.rowHeight - 8)
            radius: rowsFlick.view.themeRadius
            color: rowsFlick.view.themeLayer1
            opacity: 0.5
            visible: row >= 0 && row < rowsFlick.rowCount
                     && (row < rowsFlick.firstRow || row >= rowsFlick.firstRow + rowsFlick.builtRows)
        }
    }

    Item {
        id: rowsHost

        y: rowsFlick.firstRow * rowsFlick.rowHeight
        width: rowsFlick.width
        height: rowsFlick.contentHeight - y
        property var pulsarMeta: null
    }

    function report() {
        if (!nodeData || rowHeight <= 0 || rowCount === 0)
            return;

        if (flying) {
            settle.restart();
            return;
        }

        const first = Math.max(0, Math.floor(contentY / rowHeight));
        const last = Math.min(rowCount - 1, Math.max(first, Math.ceil((contentY + height) / rowHeight) - 1));

        if (first === reportedFirst && last === reportedLast)
            return;

        reportedFirst = first;
        reportedLast = last;
        view.emitNodeEvent(nodeData, "range", { first: first, last: last });
    }

    // One report per frame, however many things moved.
    function scheduleReport() {
        Qt.callLater(report);
    }

    // While flying, look again shortly: the rows are asked for as soon as the list slows down.
    Timer {
        id: settle

        interval: 80
        onTriggered: rowsFlick.report()
    }

    onContentYChanged: scheduleReport()
    onHeightChanged: scheduleReport()
    onRowCountChanged: scheduleReport()
    onMovementEnded: scheduleReport()
    Component.onCompleted: scheduleReport()
}
