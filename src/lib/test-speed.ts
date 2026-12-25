/**
 * For tests of speed: how long this thread has worked, in ms. By the clock on the wall, a computer that's busy with
 * something else makes quick code look slow. Node before 22.19 only has that one.
 */
export function workedMs(): number {
  if (!process.threadCpuUsage) return performance.now();
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}
