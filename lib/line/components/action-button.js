import { colors } from '../tokens.js';

/** Button opening a URI: primary orange, or (`secondary`) light gray with dark text. */
export function actionButton({ label, uri, secondary = false } = {}) {
  return {
    type: 'button',
    style: secondary ? 'secondary' : 'primary',
    color: secondary ? colors.neutralGray : colors.orange,
    height: 'sm',
    action: { type: 'uri', label, uri },
  };
}
