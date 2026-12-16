// Design tokens from the approved card mockups.
export const colors = Object.freeze({
  navy: '#0D1B2A', // header background
  orange: '#EA580C', // primary / highlight / button
  lightOrange: '#FFEDD5', // receiver avatar background
  orangeAccent: '#FDBA74',
  white: '#FFFFFF', // body
  neutralBg: '#F8FAFC', // task card
  neutralGray: '#E2E8F0', // sender avatar background + separator
  secondaryText: '#64748B', // labels
  text: '#0F172A',
  success: '#16A34A',
  danger: '#DC2626',
});

export const sizes = Object.freeze({
  bubble: 'mega',
  avatar: 44, // px
  avatarRing: '2px', // orange ring around the photo of the person who must act next
  paddingHeader: '16px',
  paddingBody: '16px',
  paddingCard: '12px',
  cardRadius: '8px',
});

export const limits = Object.freeze({
  altText: 400,
  taskNameLines: 3,
  personNameLines: 2,
  workPlanRows: 20, // max time rows in a Daily Work Plan card; the rest → "+N more"
  workPlanTaskLines: 2,
});

export const schedule = Object.freeze({
  timeColumnWidth: '84px', // fits "09:00 - 12:00" at size xs so all time columns line up
});
