import { createController } from './controller';

/**
 * Entry point. Runs only on https://www.strava.com/activities/*.
 * Nothing is sent until the user clicks one of our buttons; the only
 * automatic requests are same-origin GETs of activity pages for rows
 * visible in the group list the user opened, to show the right button state.
 */
function start() {
  // One instance per page: two controllers would fight over the same buttons,
  // each re-rendering the other's changes in an endless MutationObserver loop.
  const root = document.documentElement;
  if (root.dataset.gkLoaded) return;
  root.dataset.gkLoaded = '1';

  const controller = createController();

  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      controller.scan();
    }, 50);
  };

  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  controller.scan();
}

start();
