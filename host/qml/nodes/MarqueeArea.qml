import QtQuick

// Rubber-band selection over a node that listens to "marquee": dragging with the mouse draws a band,
// and the selectKey of every node it touches goes to the app. Clicks and touch pass through untouched.
// It is a handler, not an item, so a layout never places it as one of the node's children.
DragHandler {
    id: drag

    required property Window view
    property var nodeData: null
    // Where the band is drawn: the window's overlay, above everything the node holds.
    property Item layer: null

    // Whatever already lies under the band in the content, kept while rows scroll out and are destroyed.
    property var held: ({})
    property var flick: null
    property point originInContent: Qt.point(0, 0)
    property bool additive: false
    property real reportedAT: 0
    property rect box: Qt.rect(0, 0, 0, 0)
    // Its partner that turns a click on empty space into an empty band; set by the view.
    property var tap: null
    readonly property Item area: parent

    target: null
    acceptedDevices: PointerDevice.Mouse
    acceptedButtons: Qt.LeftButton
    dragThreshold: 4
    grabPermissions: PointerHandler.CanTakeOverFromAnything

    function findFlick(item) {
        for (let i = 0; i < item.children.length; i++) {
            const kid = item.children[i];

            if (kid.contentY !== undefined && kid.contentHeight !== undefined)
                return kid;

            const inner = findFlick(kid);

            if (inner)
                return inner;
        }

        return null;
    }

    function contentPoint(x, y) {
        return flick ? Qt.point(x, y + flick.contentY) : Qt.point(x, y);
    }

    function measure() {
        const now = contentPoint(centroid.position.x, centroid.position.y);
        const dy = flick ? flick.contentY : 0;

        box = Qt.rect(Math.min(originInContent.x, now.x), Math.min(originInContent.y, now.y) - dy,
                      Math.abs(now.x - originInContent.x), Math.abs(now.y - originInContent.y));
    }

    function hits() {
        const keys = {};
        const items = view.selectables;

        for (const key in held)
            keys[key] = true;

        for (const key in items) {
            const item = items[key];

            // Destroyed with its row; whatever it was under the band stays as it was.
            if (!item || !item.visible)
                continue;

            const p = item.mapToItem(area, 0, 0);
            const inside = p.x < box.x + box.width && p.x + item.width > box.x && p.y < box.y + box.height
                    && p.y + item.height > box.y;

            if (inside)
                keys[key] = true;
            else
                delete keys[key];
        }

        held = keys;

        return Object.keys(keys);
    }

    function report(done) {
        measure();
        bandItem.place();

        const now = Date.now();

        // One report per frame at most, however fast the pointer moves; the last one always goes.
        if (!done && now - reportedAT < 16)
            return;

        reportedAT = now;
        view.emitNodeEvent(nodeData, "marquee", { keys: hits(), additive: additive, done: done });
    }

    onActiveChanged: {
        if (active) {
            const mods = view.nativeRenderer ? view.nativeRenderer.keyboardModifiers() : 0;

            flick = area.contentY !== undefined ? area : findFlick(area);
            additive = (mods & (Qt.ControlModifier | Qt.ShiftModifier)) !== 0;
            held = ({});
            originInContent = contentPoint(centroid.pressPosition.x, centroid.pressPosition.y);
            bandItem.parent = layer;
            edge.start();
            report(false);
            return;
        }

        edge.stop();
        report(true);
        bandItem.visible = false;
    }

    onCentroidChanged: {
        if (active)
            report(false);
    }

    // Near the top or bottom edge the content scrolls, so the band can reach rows below the fold.
    property Timer edge: Timer {
        interval: 16
        repeat: true
        onTriggered: {
            if (!drag.flick)
                return;

            const y = drag.centroid.position.y;
            const zone = 48;
            const step = y < zone ? -(zone - y) / 2 : y > drag.area.height - zone ? (y - (drag.area.height - zone)) / 2 : 0;

            if (step === 0)
                return;

            const max = Math.max(0, drag.flick.contentHeight - drag.flick.height);

            drag.flick.contentY = Math.max(0, Math.min(max, drag.flick.contentY + step));
            drag.report(false);
        }
    }

    property Rectangle bandItem: Rectangle {
        function place() {
            if (!drag.layer || !drag.area)
                return;

            const p = drag.area.mapToItem(drag.layer, drag.box.x, drag.box.y);

            x = p.x;
            y = p.y;
            width = drag.box.width;
            height = drag.box.height;
            visible = drag.active;
        }

        visible: false
        z: 100
        color: Qt.rgba(drag.view.themePrimary.r, drag.view.themePrimary.g, drag.view.themePrimary.b, 0.15)
        border.color: drag.view.themePrimary
        border.width: 1
        radius: 2
    }
}
