export function isSampleData(): boolean {
  return (process.env.DATABASE_URL?.trim() ?? "") === "";
}
