// Erro de regra de negócio com status e código HTTP do contrato da API.
// Os services lançam AppError; o errorHandler de http/ traduz para {"error", "message"}.
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
