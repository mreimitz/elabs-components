/** How a browser test opens a stored page. Not exported from the package. */

/** What the toolbar of Storybook sets on its own `<html>`. */
const ROOT_ATTRIBUTES = ["data-theme", "data-density", "data-decoration"];

/**
 * Writes `html`, the `document` of `renderSurfaceToHtml`, into `frame`: a page of its own, with its
 * own `<html>`, ids and landmarks. It gets the stylesheets and the theme of the story around it.
 * Resolves with the document once its styles, fonts and pictures are there.
 */
export async function openSiteDocument(frame: HTMLIFrameElement, html: string): Promise<Document> {
  const own = frame.contentDocument!;
  own.open();
  own.write(html);
  own.close();
  const styles = [...document.head.querySelectorAll("style, link[rel=stylesheet]")].map((node) =>
    own.importNode(node, true),
  );
  const loaded = styles
    .filter((node) => node.matches("link"))
    .map((link) => new Promise((done) => link.addEventListener("load", done, { once: true })));
  own.head.append(...styles);
  for (const name of ROOT_ATTRIBUTES) {
    const value = document.documentElement.getAttribute(name);
    if (value !== null) own.documentElement.setAttribute(name, value);
  }
  await Promise.all(loaded);
  await Promise.all([...own.images].map((image) => image.decode()));
  await own.fonts.ready;
  await settled(own);
  return own;
}

/**
 * Waits until `page` is drawn as it now is. Call it after each change, such as a new width of its
 * frame. Right after it the page still has its old width and colours: a frame is resized with the
 * next paint, and with less motion asked for, the theme gives each element a very short transition.
 */
export async function settled(page: Document) {
  const nextFrame = () => new Promise((done) => page.defaultView!.requestAnimationFrame(done));
  await nextFrame();
  await nextFrame();
  const ending = page
    .getAnimations()
    .filter(({ effect }) => Number.isFinite(effect?.getComputedTiming().endTime));
  await Promise.allSettled(ending.map(({ finished }) => finished));
}
