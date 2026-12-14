import { createController } from './controller';

/**
 * Entry point. Runs only on https://www.strava.com/activities/*.
 * Nothing is sent until the user clicks one of our buttons; the only
 * automatic requests are same-origin GETs of activity pages for rows
 * visible in the group list the user opened, to show the right button state.
 */
const controller = createController();

let scheduled = false;
function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    controller.scan();
  }, 50);
}

new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
controller.scan();
