// POST /api/v1/embed — thin handler. Logic: lib/embedding. Contract: openapi.yaml.
import { embed } from '../../lib/embedding';
import { postHandler } from '../../lib/http';
import { parseEmbed } from '../../lib/validate';

export default postHandler(async (body) => embed(parseEmbed(body)));
