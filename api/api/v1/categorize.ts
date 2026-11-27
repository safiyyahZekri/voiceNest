// POST /api/v1/categorize — thin handler. Logic: lib/categorization. Contract: openapi.yaml.
import { categorize } from '../../lib/categorization';
import { postHandler } from '../../lib/http';
import { parseCategorize } from '../../lib/validate';

export default postHandler(async (body) => categorize(parseCategorize(body)));
