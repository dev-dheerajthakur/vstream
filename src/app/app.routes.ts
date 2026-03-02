import { Router } from "express";
import { appController } from "./app.controller";

const appRouter = Router();

appRouter.get('/', appController)
export default appRouter;