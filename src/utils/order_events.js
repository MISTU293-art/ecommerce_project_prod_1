import { EventEmitter } from "events";

const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(1000);

function publishOrderEvent(event) {
  orderEvents.emit("order", {
    ...event,
    timestamp: new Date().toISOString(),
  });
}

function subscribeToOrderEvents(listener) {
  orderEvents.on("order", listener);
  return () => orderEvents.off("order", listener);
}

export { publishOrderEvent, subscribeToOrderEvents };
