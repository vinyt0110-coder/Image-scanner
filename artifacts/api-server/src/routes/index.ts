import { Router, type IRouter } from "express";
import healthRouter from "./health";
import analyzeRouter from "./analyze";
import storageRouter from "./storage";
import scansRouter from "./scans";

const router: IRouter = Router();

router.use(healthRouter);
router.use(analyzeRouter);
router.use(storageRouter);
router.use(scansRouter);

export default router;
