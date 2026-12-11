export class GameError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GameError";
    this.status = status;
  }
}
