/** Every language's words at once, for what isn't a page: the Android runner, the videos and tests. A page loads the words it needs (./words). */
import { addWords } from "./core";
import { ES } from "./es";
import { fillEs } from "./es/fill";

addWords("es", ES, fillEs);
