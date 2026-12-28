/** For tests: the radars outside the US and Canada are in intl.ts's table at once, without Italy's. A page mustn't import it: it would put Europe's whole picture under Italy's (intl-load.ts). */
import { addRadars } from "./intl";
import { FAR } from "./intl-table";

addRadars(FAR);
