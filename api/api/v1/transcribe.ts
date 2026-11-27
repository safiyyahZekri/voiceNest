// POST /api/v1/transcribe — thin handler. Logic: lib/transcription. Contract: openapi.yaml.
import { postHandler } from '../../lib/http';
import { transcribe } from '../../lib/transcription';
import { parseTranscribe } from '../../lib/validate';

export default postHandler(async (body) => transcribe(parseTranscribe(body)));
