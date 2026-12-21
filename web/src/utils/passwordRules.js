const RULE_LABELS = {
  tr: {
    len: 'En az 8 karakter olmalı',
    upper: 'En az bir büyük harf içermeli',
    lower: 'En az bir küçük harf içermeli',
    digit: 'En az bir rakam içermeli',
    special: 'En az bir özel karakter içermeli',
    space: 'Boşluk içermemeli'
  },
  en: {
    len: 'At least 8 characters long',
    upper: 'Must include an uppercase letter',
    lower: 'Must include a lowercase letter',
    digit: 'Must include a number',
    special: 'Must include a special character',
    space: 'Must not contain spaces'
  },
  zh: {
    len: '至少 8 个字符',
    upper: '至少包含一个大写字母',
    lower: '至少包含一个小写字母',
    digit: '至少包含一个数字',
    special: '至少包含一个特殊字符',
    space: '不能包含空格'
  },
  hi: {
    len: 'कम से कम 8 अक्षर होने चाहिए',
    upper: 'कम से कम एक बड़ा अक्षर शामिल हो',
    lower: 'कम से कम एक छोटा अक्षर शामिल हो',
    digit: 'कम से कम एक अंक शामिल हो',
    special: 'कम से कम एक विशेष वर्ण शामिल हो',
    space: 'खाली स्थान नहीं होना चाहिए'
  },
  es: {
    len: 'Al menos 8 caracteres',
    upper: 'Debe incluir una letra mayúscula',
    lower: 'Debe incluir una letra minúscula',
    digit: 'Debe incluir al menos un número',
    special: 'Debe incluir un carácter especial',
    space: 'No debe contener espacios'
  },
  fr: {
    len: 'Au moins 8 caractères',
    upper: 'Doit contenir une majuscule',
    lower: 'Doit contenir une minuscule',
    digit: 'Doit contenir au moins un chiffre',
    special: 'Doit contenir un caractère spécial',
    space: "Ne doit pas contenir d'espaces"
  }
};

export function getPasswordChecks(value, locale = 'tr') {
  const val = String(value ?? '');
  const labels = RULE_LABELS[locale] ?? RULE_LABELS.tr;
  return [
    { key: 'len', ok: val.length >= 8, label: labels.len },
    { key: 'upper', ok: /\p{Lu}/u.test(val), label: labels.upper },
    { key: 'lower', ok: /\p{Ll}/u.test(val), label: labels.lower },
    { key: 'digit', ok: /\d/.test(val), label: labels.digit },
    { key: 'special', ok: /[^\p{L}\d\s]/u.test(val), label: labels.special },
    { key: 'space', ok: val.length > 0 && !/\s/.test(val), label: labels.space }
  ];
}

export function isPasswordStrong(value) {
  return getPasswordChecks(value).every((rule) => rule.ok);
}
