/**
 * With this, what reads alerts knows what a civil emergency message orders. Whatever reads them imports it; a page's first
 * load asks for it only when there is such a message (feeds/alerts.ts). civil-orders.test.ts sees to it.
 */
import { knowOrders } from "./alerts";
import { civilOrder } from "./civil-orders";

knowOrders(civilOrder);
