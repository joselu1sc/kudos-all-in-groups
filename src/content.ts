import { createController } from './controller';
import { createFeedController } from './feed';

/**
 * Entry point. Runs on https://www.strava.com/activities/*, /dashboard* and /athletes/*.
 * Nothing is sent until the user clicks one of our buttons. The only automatic
 * requests are, on activity pages, same-origin GETs of activity pages for rows
 * visible in the group list the user opened. The feed makes no request before a click.
 */
function start() {
  // One instance per page: two controllers would fight over the same buttons,
  // each re-rendering the other's changes in an endless MutationObserver loop.
  const root = document.documentElement;
  if (root.dataset.gkLoaded) return;
  root.dataset.gkLoaded = '1';

  // The feed and athlete profiles show the same group-run cards.
  const onFeed = /^\/(dashboard|athletes\/)/.test(location.pathname);
  const controller = onFeed ? createFeedController() : createController();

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
