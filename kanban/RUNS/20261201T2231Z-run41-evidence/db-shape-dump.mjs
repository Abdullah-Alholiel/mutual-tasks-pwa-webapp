// Try-catch window probe: wrap the render of needsActionTasks path in try/catch via
// error event on window BEFORE React loads, and ALSO try SSR-free unit execution of the
// filter utils against a real due-today task shape pulled from the staging DB.
import { execSync } from 'node:child_process';
const sql = (q) => execSync(`docker exec momentum-db psql -U supabase_admin -d postgres -t -A -c "${q}"`).toString().trim();

// What does a REAL task row + status look like for qa-bot right after creation?
console.log('=== task_statuses rows for a fresh due-today task (column names + types) ===');
console.log(sql(`SELECT column_name||' '||data_type||' nullable='||is_nullable FROM information_schema.columns WHERE table_name='task_statuses' ORDER BY ordinal_position`));
console.log('=== tasks columns ===');
console.log(sql(`SELECT column_name||' '||data_type FROM information_schema.columns WHERE table_name='tasks' ORDER BY ordinal_position`));
console.log('=== completion_logs columns ===');
console.log(sql(`SELECT column_name||' '||data_type FROM information_schema.columns WHERE table_name='completion_logs' ORDER BY ordinal_position`));
console.log('=== user_stats columns ===');
console.log(sql(`SELECT column_name||' '||data_type FROM information_schema.columns WHERE table_name='user_stats' ORDER BY ordinal_position`));
