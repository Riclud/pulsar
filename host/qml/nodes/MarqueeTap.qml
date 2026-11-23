import QtQuick

// A mouse click on a marquee node that lands on none of its selectable children is an empty band, so the
// app clears its selection the way a file manager does. It only watches: the children still get their taps.
TapHandler {
    id: tap

    required property Window view
    property var nodeData: null
    readonly property Item area: parent

    acceptedDevices: PointerDevice.Mouse
    acceptedButtons: Qt.LeftButton
    gesturePolicy: TapHandler.DragThreshold

    function overSelectable(x, y) {
        const items = view.selectables;

        for (const key in items) {
            const item = items[key];

            if (!item || !item.visible)
                continue;

            const p = item.mapToItem(area, 0, 0);

            if (x >= p.x && x < p.x + item.width && y >= p.y && y < p.y + item.height)
                return true;
        }

        return false;
    }

    onTapped: function (eventPoint) {
        const mods = view.nativeRenderer ? view.nativeRenderer.keyboardModifiers() : 0;

        // Ctrl and Shift clicks extend a selection; they never clear it.
        if (mods & (Qt.ControlModifier | Qt.ShiftModifier))
            return;

        if (overSelectable(eventPoint.position.x, eventPoint.position.y))
            return;

        view.emitNodeEvent(nodeData, "marquee", { keys: [], additive: false, done: true });
    }
}
