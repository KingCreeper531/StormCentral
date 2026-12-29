/** For tests: the radars outside the US and Canada are in intl.ts's table at once, as from a server that makes Europe's and Brazil's. A page mustn't import it: what's there is for intl-load.ts to say. */
import { addRadars } from "./intl";
import { tableOf } from "./intl-table";

addRadars(tableOf(["opera", "brazil"], false));
