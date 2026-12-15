import { colors } from '../tokens.js';

/** Primary orange button opening a URI. */
export function actionButton({ label, uri } = {}) {
  return {
    type: 'button',
    style: 'primary',
    color: colors.orange,
    height: 'sm',
    action: { type: 'uri', label, uri },
  };
}
