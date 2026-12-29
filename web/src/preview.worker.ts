import {
  createPlayer,
  type PreviewStart,
  type PreviewState,
  type PreviewReply,
} from './preview-player';

// The transferred canvas stays in this worker. Only controls and frame
// metadata cross the boundary, never pixel buffers or simulation state.
const reply = (message: PreviewReply) => self.postMessage(message);
let update: ReturnType<typeof createPlayer>;
self.onmessage = ({ data }: MessageEvent<PreviewStart | PreviewState>) => {
  if ('canvas' in data) {
    update = createPlayer(data.canvas, data.mobile, reply, (error) =>
      reply({ error: String(error) }),
    );
  } else update(data);
};
