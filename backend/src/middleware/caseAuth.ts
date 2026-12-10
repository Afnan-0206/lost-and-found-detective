import type { NextFunction, Request, Response } from 'express';
import { AppError } from './errorHandler.js';
import { resolveCaseByToken, type CaseContext } from '../security/caseTokenService.js';

declare module 'express-serve-static-core' {
  interface Request {
    caseContext?: CaseContext;
  }
}

export function requireCaseToken(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new AppError(401, 'CASE_TOKEN_REQUIRED', 'A valid private case-access token is required'));
    return;
  }

  const rawToken = authHeader.slice('Bearer '.length).trim();
  const ctx = resolveCaseByToken(rawToken);
  if (!ctx) {
    next(new AppError(401, 'INVALID_CASE_TOKEN', 'Invalid or revoked private case-access token'));
    return;
  }

  req.caseContext = ctx;
  next();
}

export function requireCaseAccess(paramName = 'id') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.caseContext) {
      next(new AppError(401, 'CASE_TOKEN_REQUIRED', 'Private case-access token is required'));
      return;
    }
    const targetCaseId = String(req.params[paramName] ?? '');
    if (req.caseContext.reportId !== targetCaseId) {
      next(new AppError(403, 'FORBIDDEN', 'This access token does not authorize the requested case'));
      return;
    }
    next();
  };
}
