/** Does a job once, when the element is about to come into view. Returns a function that gives up. */
export function whenNear(element: Element, job: () => void): () => void {
  const sight = new IntersectionObserver(
    (entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      sight.disconnect();
      job();
    },
    { rootMargin: "400px" },
  );
  sight.observe(element);
  return () => sight.disconnect();
}
