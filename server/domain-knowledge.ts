const taxonomy = {
  title: 'The Behavior Change Technique Taxonomy (v1) of 93 Hierarchically Clustered Techniques',
  year: 2013,
  doi: '10.1007/s12160-013-9486-6',
  limitation: 'تصنيف للتقنيات، وقد تختلف نتائج تطبيقها حسب السياق.',
}
const planning = {
  title: 'Implementation Intentions and Goal Achievement: A Meta-Analysis of Effects and Processes',
  year: 2006,
  doi: '10.1016/S0065-2601(06)38002-1',
  limitation: 'تختلف النتائج باختلاف الهدف والعوائق.',
}
const recall = {
  title: 'Test-Enhanced Learning: Taking Memory Tests Improves Long-Term Retention',
  year: 2006,
  doi: '10.1111/j.1467-9280.2006.01693.x',
  limitation: 'كانت التجارب على نصوص تعليمية.',
}
const spacing = {
  title: 'Distributed practice in verbal recall tasks: A review and quantitative synthesis',
  year: 2006,
  doi: '10.1037/0033-2909.132.3.354',
  limitation: 'تعتمد المسافة المناسبة على مدة الاحتفاظ المطلوبة.',
}
const formation = {
  title: 'How are habits formed: Modelling habit formation in the real world',
  year: 2010,
  doi: '10.1002/ejsp.674',
  limitation: 'دراسة على سلوكيات يومية مختارة ذاتيًا ومدة تكوّن العادة اختلفت بين المشاركين.',
}
const automaticity = {
  title: 'Towards parsimony in habit measurement: Testing the convergent and predictive validity of an automaticity subscale of the Self-Report Habit Index',
  year: 2012,
  doi: '10.1186/1479-5868-9-102',
  limitation: 'التقييم المختصر في التطبيق تأمل ذاتي غير معتمد، ولا يمثّل المقياس المدروس.',
}
const strategies = [
  ['cue', 'إشارة ثابتة', 'بدء عادة', 'اختر روتينًا ثابتًا وابدأ الخطوة المطلوبة بعده مباشرة.', [formation, taxonomy]],
  ['if-then', 'خطة إذا حدث كذا', 'تجاوز عائق', 'حدّد عائقًا متوقعًا واكتب خطوة بديلة محددة لتنفذها عند حدوثه.', [planning]],
  ['environment', 'تهيئة البيئة', 'تقليل سلوك', 'أبعد المشتّت عن مكان العمل وجهّز أدوات النشاط الذي اخترته.', [taxonomy]],
  ['substitution', 'استبدال السلوك', 'تقليل سلوك', 'اختر نشاطًا بديلًا قصيرًا وجهّز ما تحتاجه قبل ظهور المحفّز.', [taxonomy]],
  ['graded', 'خطوات متدرجة', 'بدء عادة', 'ابدأ بخطوة يسهل تكرارها ثم زدها حسب قدرتك.', [taxonomy]],
  ['monitor', 'المراقبة الذاتية', 'متابعة السلوك', 'سجّل الكمية والسياق بعد النشاط وحدّد ما تكرّر في نهاية الأسبوع.', [taxonomy, automaticity]],
  ['reward', 'تعزيز إيجابي', 'الاستمرار', 'اختر مكافأة بسيطة بعد تنفيذ الخطوة المتفق عليها.', [taxonomy]],
  ['recovery', 'العودة بعد التعثّر', 'التعامل مع الانتكاسة', 'لاحظ السياق وخطّط لأقرب فرصة تستطيع فيها تنفيذ خطوة صغيرة.', [planning, taxonomy]],
  ['retrieval', 'الاسترجاع والمراجعة المتباعدة', 'التعلم والمراجعة', 'حاول الاسترجاع قبل النظر للمصدر، ثم صحّح الأخطاء وحدد موعد المراجعة المقبلة.', [recall, spacing]],
  ['time-block', 'تحديد الهدف وحجز الوقت', 'التخطيط', 'اختر خطوة قابلة للقياس وخصّص لها وقتًا متاحًا في التقويم.', [planning, taxonomy]],
] as const

export const knowledge = strategies.map(([id, title, appliesTo, step, sources]) => ({
  id, title, purpose: title, appliesTo, steps: [step],
  sources: sources.map(source => ({ ...source, url: 'https://doi.org/' + source.doi })),
}))
export const coping = {
  boredom: 'أجّل التصرف خمس دقائق واختر نشاطًا قصيرًا مثل المشي أو قراءة صفحة.',
  stress: 'ابتعد عن المحفّز لدقائق وانتقل إلى مكان أهدأ، ثم اختر خطوة بسيطة.',
  fatigue: 'خذ استراحة قصيرة وأبعد المشتّت حتى تنتهي الاستراحة.',
  avoidance: 'ابدأ بدقيقتين من أصغر خطوة في المهمة، ثم قيّم رغبتك مرة أخرى.',
  other: 'أبعد المحفّز واختر بديلًا لخمس دقائق، ثم سجّل ما ساعدك.',
}
