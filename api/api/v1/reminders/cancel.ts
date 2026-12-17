// POST /api/v1/reminders/cancel — cancel a Web Push reminder by its id. Thin handler. Logic: lib/reminders.
import { postHandler } from '../../../lib/http';
import { cancelReminder } from '../../../lib/reminders';
import { parseCancelReminder } from '../../../lib/validate';

export default postHandler(async (body) => cancelReminder(parseCancelReminder(body)));
