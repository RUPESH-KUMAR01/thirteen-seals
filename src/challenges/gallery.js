// Placeholder: replaced by the real trial.
export default function create(ctx) {
  ctx.toast('This trial is still being carved…');
  setTimeout(() => ctx.finish(false), 0);
  return { update() {}, cleanup() {} };
}
