import { config } from 'dotenv';
import express, { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import appRouter from './app/app.routes';
import './app/bull/queue'

config();

const app = express();

app.use(express.json({limit: 5000000}), (error: any, req: Request, res:Response)=>{
  if(error){
    return res.status(400).json({
      success: false,
      error
    });
  }
})

app.use("/", appRouter)

export default app;