export interface CliIo {
  readonly stdout: (message: string) => void;
  readonly stderr: (message: string) => void;
}
