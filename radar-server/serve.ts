/** Starts the program (answers.ts says what it is). On this machine only: the app's server comes in by the encrypted line (vps/line.sh). */
import { constants, setPriority } from "node:os";
import { radarServer, resting } from "./answers";

const HOST = process.env.RADAR_HOST ?? "127.0.0.1";
const PORT = Number(process.env.RADAR_PORT ?? 8092);

setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
const server = radarServer();
server.listen(PORT, HOST, () => console.log(`Radar pictures on ${HOST}:${PORT}, of ${process.env.ABROAD_RADAR || "no country"}`));
// Sent to rest it ends, and is started anew (vps/europe.sh) with nothing in its memory: then it only says that it rests.
const rested = resting();
setInterval(() => {
  if (!rested && resting()) process.exit(0);
}, 5_000).unref();
// Questions under way are answered; for the rest the page asks again.
process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 5_000).unref();
});
