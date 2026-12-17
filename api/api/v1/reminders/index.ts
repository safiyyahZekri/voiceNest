// POST /api/v1/reminders — schedule a Web Push reminder (web app). Thin handler. Logic: lib/reminders. Contract: openapi.yaml.
import { postHandler } from '../../../lib/http';
import { scheduleReminder } from '../../../lib/reminders';
import { parseScheduleReminder } from '../../../lib/validate';

export default postHandler(async (body) => scheduleReminder(parseScheduleReminder(body)));
