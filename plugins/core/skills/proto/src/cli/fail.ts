/** 使う人に、stack を付けずに見せる誤り */
export class Refusal extends Error {}
export const fail = (message: string): never => { throw new Refusal(message); };
