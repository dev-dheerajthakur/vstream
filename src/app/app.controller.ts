import { NextFunction, Request, Response } from "express";

export async function appController(req: Request, res: Response, next: NextFunction) {
  res.send('hello world')
}