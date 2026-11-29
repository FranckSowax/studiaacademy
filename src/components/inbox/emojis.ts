/**
 * Émojis proposés dans la messagerie. Les gestes et les personnes sont
 * donnés en peau foncée et en peau métisse ; un groupe est dédié à l'éducation.
 */
export const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  { label: 'Visages', emojis: ['😊', '🙂', '😀', '😁', '😉', '😅', '🤗', '🤔', '😮', '😢', '🥳', '❤️'] },
  {
    label: 'Gestes — peau foncée',
    emojis: ['👋🏿', '👍🏿', '👌🏿', '👏🏿', '🙏🏿', '🤝🏿', '💪🏿', '🙌🏿', '✍🏿', '☝🏿', '🤲🏿', '✊🏿'],
  },
  {
    label: 'Gestes — peau métisse',
    emojis: ['👋🏽', '👍🏽', '👌🏽', '👏🏽', '🙏🏽', '🤝🏽', '💪🏽', '🙌🏽', '✍🏽', '☝🏽', '🤲🏽', '✊🏽'],
  },
  {
    label: 'Élèves, formateurs, professionnels',
    emojis: [
      '👩🏿‍🎓', '👨🏿‍🎓', '👩🏽‍🎓', '👨🏽‍🎓', '👩🏿‍🏫', '👨🏿‍🏫', '👩🏽‍🏫', '👨🏽‍🏫',
      '👩🏿‍💻', '👨🏿‍💻', '👩🏽‍💻', '👨🏽‍💻', '👩🏿‍💼', '👨🏿‍💼', '👩🏽‍💼', '👨🏽‍💼',
      '🙋🏿‍♀️', '🙋🏿‍♂️', '🙋🏽‍♀️', '🙋🏽‍♂️', '👩🏿‍⚕️', '👨🏿‍⚕️', '👩🏽‍⚕️', '👨🏽‍⚕️',
    ],
  },
  {
    label: 'Éducation',
    emojis: [
      '🎓', '📚', '📖', '📝', '✏️', '🖊️', '📒', '🏫', '🧠', '💡', '🖥️', '💻',
      '⌨️', '📊', '📈', '🧮', '🔬', '🏆', '🥇', '📜', '🗓️', '⏰', '🎯', '🤖',
    ],
  },
  {
    label: 'Pratique',
    emojis: ['✅', '❌', '⚠️', '📌', '📅', '📍', '📞', '📩', '💬', '💰', '🎟️', '🚀', '⭐', '🔥', '🎉', '👉'],
  },
]
