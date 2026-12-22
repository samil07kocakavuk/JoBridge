const UI_TRANSLATIONS = {
  // Common actions & labels
  'Kaydet': { en: 'Save', zh: '保存', hi: 'सहेजें', es: 'Guardar', fr: 'Enregistrer' },
  'Kaydediliyor…': { en: 'Saving…', zh: '保存中…', hi: 'सहेजा जा रहा है…', es: 'Guardando…', fr: 'Enregistrement…' },
  'Vazgeç': { en: 'Cancel', zh: '取消', hi: 'रद्द करें', es: 'Cancelar', fr: 'Annuler' },
  'Sil': { en: 'Delete', zh: '删除', hi: 'हटाएँ', es: 'Eliminar', fr: 'Supprimer' },
  'Geri': { en: 'Back', zh: '返回', hi: 'वापस', es: 'Volver', fr: 'Retour' },
  'Geri dön': { en: 'Go back', zh: '返回', hi: 'वापस जाएँ', es: 'Volver', fr: 'Retour' },
  'Kapat': { en: 'Close', zh: '关闭', hi: 'बंद करें', es: 'Cerrar', fr: 'Fermer' },
  'Gönder': { en: 'Send', zh: '发送', hi: 'भेजें', es: 'Enviar', fr: 'Envoyer' },
  'Gönderiliyor…': { en: 'Sending…', zh: '发送中…', hi: 'भेजा जा रहा है…', es: 'Enviando…', fr: 'Envoi…' },
  'Yükleniyor…': { en: 'Loading…', zh: '加载中…', hi: 'लोड हो रहा है…', es: 'Cargando…', fr: 'Chargement…' },
  'Düzenlemeyi kapat': { en: 'Close editing', zh: '关闭编辑', hi: 'संपादन बंद करें', es: 'Cerrar edición', fr: 'Fermer l’édition' },
  'Doğrula': { en: 'Verify', zh: '验证', hi: 'सत्यापित करें', es: 'Verificar', fr: 'Vérifier' },
  'Doğrulandı': { en: 'Verified', zh: '已验证', hi: 'सत्यापित', es: 'Verificado', fr: 'Vérifié' },
  'Doğrulanıyor…': { en: 'Verifying…', zh: '验证中…', hi: 'सत्यापित हो रहा है…', es: 'Verificando…', fr: 'Vérification…' },
  'Doğrulama kodu gönder': { en: 'Send verification code', zh: '发送验证码', hi: 'सत्यापन कोड भेजें', es: 'Enviar código', fr: 'Envoyer le code' },
  'Bilgi': { en: 'Info', zh: '信息', hi: 'जानकारी', es: 'Info', fr: 'Info' },
  'Tümünü gör': { en: 'See all', zh: '查看全部', hi: 'सभी देखें', es: 'Ver todo', fr: 'Tout voir' },
  'Anladım, kapat': { en: 'Got it, close', zh: '知道了，关闭', hi: 'समझ गया, बंद करें', es: 'Entendido, cerrar', fr: 'Compris, fermer' },

  // ProfileView
  'Profil fotoğrafını düzenle': { en: 'Edit profile photo', zh: '编辑头像', hi: 'प्रोफ़ाइल फ़ोटो संपादित करें', es: 'Editar foto de perfil', fr: 'Modifier la photo' },
  'Fotoğrafı buraya sürükle veya seç': { en: 'Drag photo here or choose', zh: '拖拽或选择照片', hi: 'फ़ोटो यहाँ खींचें या चुनें', es: 'Arrastra la foto o elige una', fr: 'Glissez ou choisissez une photo' },
  'JPG, PNG, WEBP · maks 3 MB': { en: 'JPG, PNG, WEBP · max 3 MB', zh: 'JPG, PNG, WEBP · 最大 3 MB', hi: 'JPG, PNG, WEBP · अधिकतम 3 MB', es: 'JPG, PNG, WEBP · máx 3 MB', fr: 'JPG, PNG, WEBP · max 3 Mo' },
  'Daire boyutu': { en: 'Circle size', zh: '圆形大小', hi: 'सर्कल आकार', es: 'Tamaño del círculo', fr: 'Taille du cercle' },
  'Boyutu ayarla': { en: 'Resize', zh: '调整大小', hi: 'आकार बदलें', es: 'Ajustar tamaño', fr: 'Redimensionner' },
  'Bilgisayardan yükle': { en: 'Upload from device', zh: '从设备上传', hi: 'डिवाइस से अपलोड करें', es: 'Subir desde dispositivo', fr: 'Importer depuis l’appareil' },
  'Yeni fotoğraf seç': { en: 'Choose new photo', zh: '选择新照片', hi: 'नई फ़ोटो चुनें', es: 'Elegir nueva foto', fr: 'Choisir une photo' },
  "Google Drive'dan yükle": { en: 'Import from Google Drive', zh: '从 Google Drive 导入', hi: 'Google Drive से आयात करें', es: 'Importar desde Google Drive', fr: 'Importer depuis Google Drive' },
  'Resmi kaldır': { en: 'Remove photo', zh: '移除照片', hi: 'फ़ोटो हटाएँ', es: 'Eliminar foto', fr: 'Supprimer la photo' },
  'İsim': { en: 'First name', zh: '名', hi: 'पहला नाम', es: 'Nombre', fr: 'Prénom' },
  'Soyisim': { en: 'Last name', zh: '姓', hi: 'उपनाम', es: 'Apellido', fr: 'Nom' },
  'Başlık': { en: 'Headline', zh: '头衔', hi: 'शीर्षक', es: 'Titular', fr: 'Titre' },
  'Ek Ad': { en: 'Additional name', zh: '别名', hi: 'अतिरिक्त नाम', es: 'Segundo nombre', fr: 'Deuxième prénom' },
  'İkinci ad / takma ad': { en: 'Middle name / nickname', zh: '中间名 / 昵称', hi: 'मध्य नाम / उपनाम', es: 'Segundo nombre / apodo', fr: 'Deuxième prénom / surnom' },
  'Sektör': { en: 'Industry', zh: '行业', hi: 'उद्योग', es: 'Sector', fr: 'Secteur' },
  'Kimlik bilgilerini düzenle': { en: 'Edit identity', zh: '编辑身份信息', hi: 'पहचान संपादित करें', es: 'Editar identidad', fr: 'Modifier l’identité' },
  'Özet': { en: 'Summary', zh: '个人简介', hi: 'सारांश', es: 'Resumen', fr: 'Résumé' },
  'Henüz profesyonel özet eklenmedi.': { en: 'No professional summary added yet.', zh: '尚未添加个人简介。', hi: 'अभी तक कोई सारांश नहीं जोड़ा गया है।', es: 'Aún no hay resumen profesional.', fr: 'Aucun résumé professionnel ajouté.' },
  'Özeti düzenle': { en: 'Edit summary', zh: '编辑简介', hi: 'सारांश संपादित करें', es: 'Editar resumen', fr: 'Modifier le résumé' },
  'Özet ekle': { en: 'Add summary', zh: '添加简介', hi: 'सारांश जोड़ें', es: 'Añadir resumen', fr: 'Ajouter un résumé' },
  'Ne yapıyorsun, hangi teknolojilerde güçlüsün, ne arıyorsun?': { en: 'What do you do, what are your strengths, what are you looking for?', zh: '您的专长、技术栈和求职目标是什么？', hi: 'आप क्या करते हैं, आपकी मुख्य क्षमताएँ और लक्ष्य क्या हैं?', es: '¿Qué haces, cuáles son tus fortalezas y qué buscas?', fr: 'Que faites-vous, quelles sont vos compétences et que recherchez-vous ?' },
  'Adres': { en: 'Address', zh: '地址', hi: 'पता', es: 'Dirección', fr: 'Adresse' },
  'Henüz adres bilgisi eklenmedi.': { en: 'No address added yet.', zh: '尚未添加地址信息。', hi: 'अभी तक कोई पता नहीं जोड़ा गया है।', es: 'Aún no hay dirección.', fr: 'Aucune adresse ajoutée.' },
  'Adres bilgilerini düzenle': { en: 'Edit address', zh: '编辑地址', hi: 'पता संपादित करें', es: 'Editar dirección', fr: 'Modifier l’adresse' },
  'Adres ekle': { en: 'Add address', zh: '添加地址', hi: 'पता जोड़ें', es: 'Añadir dirección', fr: 'Ajouter une adresse' },
  'Ülke': { en: 'Country', zh: '国家', hi: 'देश', es: 'País', fr: 'Pays' },
  'Ülke seçin': { en: 'Select country', zh: '选择国家', hi: 'देश चुनें', es: 'Seleccionar país', fr: 'Choisir un pays' },
  'Açık Adres': { en: 'Street Address', zh: '详细地址', hi: 'पूरा पता', es: 'Dirección completa', fr: 'Adresse postale' },
  'Açık adres': { en: 'Street address', zh: '详细地址', hi: 'पूरा पता', es: 'Dirección', fr: 'Adresse' },
  'Sadece ben': { en: 'Only me', zh: '仅自己', hi: 'केवल मैं', es: 'Solo yo', fr: 'Moi uniquement' },
  'İşverenler': { en: 'Employers', zh: '雇主可见', hi: 'नियोक्ता', es: 'Empleadores', fr: 'Employeurs' },
  'Herkes': { en: 'Everyone', zh: '所有人', hi: 'सभी', es: 'Todos', fr: 'Tout le monde' },
  'İletişim Bilgileri': { en: 'Contact Information', zh: '联系方式', hi: 'संपर्क जानकारी', es: 'Información de contacto', fr: 'Coordonnées' },
  'İletişim bilgilerini düzenle': { en: 'Edit contact info', zh: '编辑联系方式', hi: 'संपर्क संपादित करें', es: 'Editar contacto', fr: 'Modifier les coordonnées' },
  'E-posta': { en: 'Email', zh: '邮箱', hi: 'ईमेल', es: 'Correo electrónico', fr: 'E-mail' },
  'Telefon': { en: 'Phone', zh: '电话', hi: 'फ़ोन', es: 'Teléfono', fr: 'Téléphone' },
  'Telefon türü': { en: 'Phone type', zh: '电话类型', hi: 'फ़ोन प्रकार', es: 'Tipo de teléfono', fr: 'Type de téléphone' },
  'Doğum Tarihi': { en: 'Birthday', zh: '出生日期', hi: 'जन्म तिथि', es: 'Fecha de nacimiento', fr: 'Date de naissance' },
  'Gün': { en: 'Day', zh: '日', hi: 'दिन', es: 'Día', fr: 'Jour' },
  'Ay': { en: 'Month', zh: '月', hi: 'माह', es: 'Mes', fr: 'Mois' },
  'Yıl': { en: 'Year', zh: '年', hi: 'वर्ष', es: 'Año', fr: 'Année' },
  'Kişisel Web Sitesi': { en: 'Personal Website', zh: '个人网站', hi: 'व्यक्तिगत वेबसाइट', es: 'Sitio web personal', fr: 'Site web personnel' },
  'Web Sitesi Türü': { en: 'Website Type', zh: '网站类型', hi: 'वेबसाइट प्रकार', es: 'Tipo de sitio web', fr: 'Type de site web' },
  'Mobil': { en: 'Mobile', zh: '手机', hi: 'मोबाइल', es: 'Móvil', fr: 'Mobile' },
  'Ev': { en: 'Home', zh: '住宅', hi: 'घर', es: 'Casa', fr: 'Domicile' },
  'İş': { en: 'Work', zh: '工作', hi: 'कार्य', es: 'Trabajo', fr: 'Travail' },
  'Blog': { en: 'Blog', zh: '博客', hi: 'ब्लॉग', es: 'Blog', fr: 'Blog' },
  'Şirket': { en: 'Company', zh: '公司', hi: 'कंपनी', es: 'Empresa', fr: 'Entreprise' },
  'Diğer': { en: 'Other', zh: '其他', hi: 'अन्य', es: 'Otro', fr: 'Autre' },
  'Kişisel': { en: 'Personal', zh: '个人', hi: 'व्यक्तिगत', es: 'Personal', fr: 'Personnel' },
  'Portfolyo': { en: 'Portfolio', zh: '作品集', hi: 'पोर्टफ़ोलियो', es: 'Portafolio', fr: 'Portfolio' },
  'Profil URL': { en: 'Profile URL', zh: '个人主页链接', hi: 'प्रोफ़ाइल URL', es: 'URL del perfil', fr: 'URL du profil' },
  'Deneyim': { en: 'Experience', zh: '工作经历', hi: 'अनुभव', es: 'Experiencia', fr: 'Expérience' },
  'Deneyim ekle': { en: 'Add experience', zh: '添加经历', hi: 'अनुभव जोड़ें', es: 'Añadir experiencia', fr: 'Ajouter une expérience' },
  'Deneyimi düzenle': { en: 'Edit experience', zh: '编辑经历', hi: 'अनुभव संपादित करें', es: 'Editar experiencia', fr: 'Modifier l’expérience' },
  'Pozisyon / Unvan': { en: 'Title', zh: '职位', hi: 'पद', es: 'Cargo', fr: 'Poste' },
  'Çalışma Şekli': { en: 'Employment Type', zh: '雇佣类型', hi: 'रोज़गार प्रकार', es: 'Tipo de empleo', fr: 'Type d’emploi' },
  'Tam zamanlı': { en: 'Full-time', zh: '全职', hi: 'पूर्णकालिक', es: 'Tiempo completo', fr: 'Temps plein' },
  'Yarı zamanlı': { en: 'Part-time', zh: '兼职', hi: 'अंशकालिक', es: 'Medio tiempo', fr: 'Temps partiel' },
  'Serbest çalışan': { en: 'Self-employed', zh: '自由职业/个体', hi: 'स्व-नियोजित', es: 'Autónomo', fr: 'Indépendant' },
  'Freelance': { en: 'Freelance', zh: '自由撰稿/自由接单', hi: 'फ़्रीलांस', es: 'Freelance', fr: 'Freelance' },
  'Sözleşmeli': { en: 'Contract', zh: '合同工', hi: 'अनुबंध', es: 'Contrato', fr: 'Contrat' },
  'Staj': { en: 'Internship', zh: '实习', hi: 'इंटर्नशिप', es: 'Prácticas', fr: 'Stage' },
  'Çıraklık': { en: 'Apprenticeship', zh: '学徒', hi: 'अप्रेंटिसशिप', es: 'Aprendizaje', fr: 'Apprentissage' },
  'Mevsimlik': { en: 'Seasonal', zh: '季节性', hi: 'मौसमी', es: 'Temporal', fr: 'Saisonnier' },
  'Çalışma Modeli': { en: 'Work Model', zh: '工作模式', hi: 'कार्य मॉडल', es: 'Modalidad', fr: 'Mode de travail' },
  'Yerinde': { en: 'On-site', zh: '现场办公', hi: 'ऑन-साइट', es: 'Presencial', fr: 'Sur site' },
  'İş yerinde': { en: 'On-site', zh: '现场办公', hi: 'ऑन-साइट', es: 'Presencial', fr: 'Sur site' },
  'Hibrit': { en: 'Hybrid', zh: '混合办公', hi: 'हाइब्रिड', es: 'Híbrido', fr: 'Hybride' },
  'Uzaktan': { en: 'Remote', zh: '远程办公', hi: 'रिमोट', es: 'Remoto', fr: 'À distance' },
  'Konum': { en: 'Location', zh: '地点', hi: 'स्थान', es: 'Ubicación', fr: 'Lieu' },
  'Başlangıç': { en: 'Start Date', zh: '开始时间', hi: 'प्रारंभ तिथि', es: 'Fecha de inicio', fr: 'Date de début' },
  'Bitiş': { en: 'End Date', zh: '结束时间', hi: 'समाप्ति तिथि', es: 'Fecha de fin', fr: 'Date de fin' },
  'Halen bu pozisyonda çalışıyorum': { en: 'I currently work here', zh: '我目前在此职位就职', hi: 'मैं वर्तमान में यहाँ कार्यरत हूँ', es: 'Trabajo actualmente aquí', fr: 'J’occupe actuellement ce poste' },
  'Açıklama': { en: 'Description', zh: '描述', hi: 'विवरण', es: 'Descripción', fr: 'Description' },
  'Henüz iş deneyimi eklenmedi.': { en: 'No work experience added yet.', zh: '尚未添加工作经历。', hi: 'अभी तक कोई कार्य अनुभव नहीं जोड़ा गया है।', es: 'Aún no hay experiencia laboral.', fr: 'Aucune expérience ajoutée.' },
  'Eğitim': { en: 'Education', zh: '教育背景', hi: 'शिक्षा', es: 'Educación', fr: 'Formation' },
  'Eğitim ekle': { en: 'Add education', zh: '添加教育经历', hi: 'शिक्षा जोड़ें', es: 'Añadir educación', fr: 'Ajouter une formation' },
  'Eğitimi düzenle': { en: 'Edit education', zh: '编辑教育经历', hi: 'शिक्षा संपादित करें', es: 'Editar educación', fr: 'Modifier la formation' },
  'Okul / Üniversite': { en: 'School / University', zh: '学校 / 大学', hi: 'स्कूल / विश्वविद्यालय', es: 'Centro / Universidad', fr: 'École / Université' },
  'Okul veya üniversite seçin': { en: 'Select school or university', zh: '选择学校或大学', hi: 'स्कूल या विश्वविद्यालय चुनें', es: 'Seleccionar centro', fr: 'Choisir une école' },
  'Derece': { en: 'Degree', zh: '学位', hi: 'डिग्री', es: 'Título', fr: 'Diplôme' },
  'Derece seçin': { en: 'Select degree', zh: '选择学位', hi: 'डिग्री चुनें', es: 'Seleccionar título', fr: 'Choisir un diplôme' },
  'Bölüm / Alan': { en: 'Field of Study', zh: '专业 / 领域', hi: 'अध्ययन क्षेत्र', es: 'Área de estudio', fr: 'Domaine d’études' },
  'Bölüm veya alan seçin': { en: 'Select field of study', zh: '选择专业或领域', hi: 'अध्ययन क्षेत्र चुनें', es: 'Seleccionar área', fr: 'Choisir un domaine' },
  'Not Ortalaması': { en: 'GPA / Grade', zh: '平均绩点', hi: 'ग्रेड / GPA', es: 'Nota media', fr: 'Moyenne' },
  'Halen devam ediyorum': { en: 'Currently studying', zh: '目前在读', hi: 'वर्तमान में अध्ययनरत', es: 'Cursando actualmente', fr: 'En cours' },
  'Henüz eğitim bilgisi eklenmedi.': { en: 'No education added yet.', zh: '尚未添加教育经历。', hi: 'अभी तक कोई शिक्षा जानकारी नहीं जोड़ी गई है।', es: 'Aún no hay formación académica.', fr: 'Aucune formation ajoutée.' },
  'Bağlantılar': { en: 'Links', zh: '社交链接', hi: 'लिंक', es: 'Enlaces', fr: 'Liens' },
  'Bağlantıları düzenle': { en: 'Edit links', zh: '编辑链接', hi: 'लिंक संपादित करें', es: 'Editar enlaces', fr: 'Modifier les liens' },
  'Bağlantı ekle': { en: 'Add link', zh: '添加链接', hi: 'लिंक जोड़ें', es: 'Añadir enlace', fr: 'Ajouter un lien' },
  'Henüz GitHub veya LinkedIn bağlantısı eklenmedi.': { en: 'No GitHub or LinkedIn link added yet.', zh: '尚未添加 GitHub 或 LinkedIn 链接。', hi: 'अभी तक कोई GitHub या LinkedIn लिंक नहीं जोड़ा गया है।', es: 'Aún no hay enlace de GitHub o LinkedIn.', fr: 'Aucun lien GitHub ou LinkedIn ajouté.' },
  'Profil tamamlama': { en: 'Profile completion', zh: '资料完整度', hi: 'प्रोफ़ाइल पूर्णता', es: 'Completitud del perfil', fr: 'Profil complété' },
  'Profil fotoğrafı ekle': { en: 'Add profile photo', zh: '添加头像', hi: 'प्रोफ़ाइल फ़ोटो जोड़ें', es: 'Añadir foto de perfil', fr: 'Ajouter une photo' },
  'Başlık ekle': { en: 'Add headline', zh: '添加头衔', hi: 'शीर्षक जोड़ें', es: 'Añadir titular', fr: 'Ajouter un titre' },
  'Ülke ve şehir bilgisi ekle': { en: 'Add country & city', zh: '添加国家与城市', hi: 'देश और शहर जोड़ें', es: 'Añadir país y ciudad', fr: 'Ajouter pays et ville' },
  'E-posta adresi ekle': { en: 'Add email address', zh: '添加邮箱地址', hi: 'ईमेल पता जोड़ें', es: 'Añadir correo electrónico', fr: 'Ajouter un e-mail' },
  'E-posta adresini doğrula': { en: 'Verify email address', zh: '验证邮箱地址', hi: 'ईमेल सत्यापित करें', es: 'Verificar correo', fr: 'Vérifier l’e-mail' },
  'Telefon ve profil URL ekle': { en: 'Add phone & profile URL', zh: '添加电话与主页链接', hi: 'फ़ोन और प्रोफ़ाइल URL जोड़ें', es: 'Añadir teléfono y URL', fr: 'Ajouter téléphone et URL' },
  'Kısa profesyonel özet yaz': { en: 'Write a short summary', zh: '撰写个人简介', hi: 'संक्षिप्त सारांश लिखें', es: 'Escribir un resumen', fr: 'Rédiger un résumé' },
  'Eğitim bilgisi ekle': { en: 'Add education', zh: '添加教育经历', hi: 'शिक्षा जोड़ें', es: 'Añadir educación', fr: 'Ajouter une formation' },
  'Aktif CV oluştur': { en: 'Create active CV', zh: '创建简历', hi: 'सक्रिय सीवी बनाएँ', es: 'Crear CV activo', fr: 'Créer un CV actif' },
  'LinkedIn, GitHub veya portfolyo ekle': { en: 'Add LinkedIn, GitHub, or portfolio', zh: '添加 LinkedIn、GitHub 或作品集', hi: 'LinkedIn, GitHub या पोर्टफ़ोलियो जोड़ें', es: 'Añadir LinkedIn, GitHub o portafolio', fr: 'Ajouter LinkedIn, GitHub ou portfolio' },
  'E-posta doğrulama': { en: 'Email verification', zh: '邮箱验证', hi: 'ईमेल सत्यापन', es: 'Verificación de correo', fr: 'Vérification de l’e-mail' },
  '6 haneli doğrulama kodu': { en: '6-digit verification code', zh: '6位验证码', hi: '6 अंकों का कोड', es: 'Código de 6 dígitos', fr: 'Code à 6 chiffres' },

  // HomeView / Dashboard
  "CV'lerim": { en: 'My CVs', zh: '我的简历', hi: 'मेरे सीवी', es: 'Mis CVs', fr: 'Mes CVs' },
  'İlanları keşfet': { en: 'Explore jobs', zh: '浏览职位', hi: 'नौकरियाँ खोजें', es: 'Explorar empleos', fr: 'Explorer les offres' },
  'CV oluştur veya yükle': { en: 'Create or upload CV', zh: '创建或上传简历', hi: 'सीवी बनाएँ या अपलोड करें', es: 'Crear o subir CV', fr: 'Créer ou importer un CV' },
  'Uygun ilanları bul': { en: 'Find matching jobs', zh: '查找匹配职位', hi: 'उपयुक्त नौकरियाँ खोजें', es: 'Encontrar empleos', fr: 'Trouver des offres' },
  'Süreci takip et': { en: 'Track progress', zh: '跟踪进度', hi: 'प्रगति ट्रैक करें', es: 'Seguir el proceso', fr: 'Suivre le processus' },
  'CV Sayısı': { en: 'CVs', zh: '简历数', hi: 'सीवी संख्या', es: 'CVs', fr: 'CVs' },
  'Toplam başvuru': { en: 'Total applications', zh: '总申请数', hi: 'कुल आवेदन', es: 'Postulaciones', fr: 'Candidatures' },
  'Kısa Liste': { en: 'Shortlisted', zh: '入围', hi: 'शॉर्टलिस्ट', es: 'Preseleccionado', fr: 'Présélection' },
  'Olumlu ilerleyen': { en: 'In progress', zh: '进展顺利', hi: 'सकारात्मक प्रगति', es: 'En progreso', fr: 'En bonne voie' },
  'Planlanan görüşme': { en: 'Scheduled interviews', zh: '已安排面试', hi: 'निर्धारित साक्षात्कार', es: 'Entrevistas', fr: 'Entretiens prévus' },
  'Son Başvurular': { en: 'Recent Applications', zh: '最近申请', hi: 'हाल के आवेदन', es: 'Postulaciones recientes', fr: 'Candidatures récentes' },
  'Öne Çıkan İlanlar': { en: 'Featured Jobs', zh: '精选职位', hi: 'प्रमुख नौकरियाँ', es: 'Empleos destacados', fr: 'Offres à la une' },
  'Tüm ilanlar': { en: 'All jobs', zh: '全部职位', hi: 'सभी नौकरियाँ', es: 'Todos los empleos', fr: 'Toutes les offres' },
  'Henüz ilan bulunmuyor.': { en: 'No jobs available yet.', zh: '暂无职位。', hi: 'अभी कोई नौकरी उपलब्ध नहीं है।', es: 'Aún no hay empleos.', fr: 'Aucune offre disponible.' },
  'Henüz başvurunuz yok': { en: 'No applications yet', zh: '暂无申请记录', hi: 'अभी कोई आवेदन नहीं', es: 'Aún no tienes postulaciones', fr: 'Aucune candidature pour le moment' },
  'İlanlara göz at': { en: 'Browse jobs', zh: '浏览职位', hi: 'नौकरियाँ देखें', es: 'Ver empleos', fr: 'Parcourir les offres' },
  'Aktif CV': { en: 'Active CV', zh: '当前简历', hi: 'सक्रिय सीवी', es: 'CV activo', fr: 'CV actif' },

  // Jobs, CVs, Applications, Messages, Help, Research, Employer
  'Pozisyon, yetkinlik veya şirket': { en: 'Title, skill, or company', zh: '职位、技能或公司', hi: 'पद, कौशल या कंपनी', es: 'Puesto, habilidad o empresa', fr: 'Poste, compétence ou entreprise' },
  'Pozisyon, şirket veya yetkinlik': { en: 'Title, company, or skill', zh: '职位、公司或技能', hi: 'पद, कंपनी या कौशल', es: 'Puesto, empresa o habilidad', fr: 'Poste, entreprise ou compétence' },
  'Şehir veya Uzaktan': { en: 'City or Remote', zh: '城市或远程', hi: 'शहर या रिमोट', es: 'Ciudad o Remoto', fr: 'Ville ou À distance' },
  'Şehir veya çalışma şekli': { en: 'City or work type', zh: '城市或工作方式', hi: 'शहर या कार्य प्रकार', es: 'Ciudad o modalidad', fr: 'Ville ou type' },
  'Hızlı filtreler': { en: 'Quick filters', zh: '快捷筛选', hi: 'त्वरित फ़िल्टर', es: 'Filtros rápidos', fr: 'Filtres rapides' },
  'İlan Ara': { en: 'Search Jobs', zh: '搜索职位', hi: 'नौकरी खोजें', es: 'Buscar empleos', fr: 'Rechercher' },
  'Yeni CV': { en: 'New CV', zh: '新建简历', hi: 'नया सीवी', es: 'Nuevo CV', fr: 'Nouveau CV' },
  'İlk CV\'yi oluştur': { en: 'Create first CV', zh: '创建第一份简历', hi: 'पहला सीवी बनाएँ', es: 'Crear primer CV', fr: 'Créer un premier CV' },
  'Yeni ilan': { en: 'New job', zh: '发布新职位', hi: 'नई नौकरी', es: 'Nuevo empleo', fr: 'Nouvelle offre' },
  'İlanlarım': { en: 'My Jobs', zh: '我的职位', hi: 'मेरी नौकरियाँ', es: 'Mis empleos', fr: 'Mes offres' },
  'Başvurular': { en: 'Applications', zh: '申请记录', hi: 'आवेदन', es: 'Postulaciones', fr: 'Candidatures' },
  'Başvurularım': { en: 'My Applications', zh: '我的申请', hi: 'मेरे आवेदन', es: 'Mis postulaciones', fr: 'Mes candidatures' },
  'Uyum skoru': { en: 'Match score', zh: '匹配度', hi: 'मैच स्कोर', es: 'Compatibilidad', fr: 'Score' },
  'Henüz mesaj yok': { en: 'No messages yet', zh: '暂无消息', hi: 'अभी कोई संदेश नहीं', es: 'Sin mensajes aún', fr: 'Aucun message' },
  'Hiç mesaj yok.': { en: 'No messages yet.', zh: '暂无消息。', hi: 'कोई संदेश नहीं।', es: 'No hay mensajes.', fr: 'Aucun message.' },
  'Sonuç bulunamadı.': { en: 'No results found.', zh: '未找到结果。', hi: 'कोई परिणाम नहीं मिला।', es: 'No se encontraron resultados.', fr: 'Aucun résultat trouvé.' },
  'Kişi veya mesaj ara…': { en: 'Search people or messages…', zh: '搜索联系人或消息…', hi: 'लोग या संदेश खोजें…', es: 'Buscar personas o mensajes…', fr: 'Rechercher des personnes ou messages…' },
  'Kişi veya mesaj ara': { en: 'Search people or messages', zh: '搜索联系人或消息', hi: 'लोग या संदेश खोजें', es: 'Buscar personas o mensajes', fr: 'Rechercher des personnes ou messages' },
  'Henüz mesaj yok. İlk mesajı yaz.': { en: 'No messages yet. Write the first message.', zh: '暂无消息，发送第一条消息吧。', hi: 'अभी कोई संदेश नहीं। पहला संदेश लिखें।', es: 'Sin mensajes aún. Escribe el primero.', fr: 'Aucun message. Écrivez le premier.' },
  'Mesajını yaz…': { en: 'Write your message…', zh: '输入消息…', hi: 'अपना संदेश लिखें…', es: 'Escribe tu mensaje…', fr: 'Écrivez votre message…' },
  'Konuşma seç.': { en: 'Select a conversation.', zh: '请选择一个对话。', hi: 'एक बातचीत चुनें।', es: 'Selecciona una conversación.', fr: 'Sélectionnez une conversation.' },
  'Soldaki listeden bir başvuru konuşması aç.': { en: 'Open a conversation from the list on the left.', zh: '从左侧列表中打开一个对话。', hi: 'बाईं सूची से एक बातचीत खोलें।', es: 'Abre una conversación de la lista izquierda.', fr: 'Ouvrez une conversation dans la liste de gauche.' },
  'Henüz mesajlaşma yok. Bir aday karnesinden “Mesaj” ile başlatabilirsin.': { en: 'No conversations yet.', zh: '暂无对话。', hi: 'अभी कोई बातचीत नहीं है।', es: 'Aún no hay conversaciones.', fr: 'Aucune conversation pour le moment.' },
  'Aday': { en: 'Candidate', zh: '求职者', hi: 'उम्मीदवार', es: 'Candidato', fr: 'Candidat' },
  'İşveren': { en: 'Employer', zh: '雇主', hi: 'नियोक्ता', es: 'Empleador', fr: 'Employeur' },
  'Sen': { en: 'You', zh: '你', hi: 'आप', es: 'Tú', fr: 'Vous' },
  'Yardım Merkezi': { en: 'Help Center', zh: '帮助中心', hi: 'सहायता केंद्र', es: 'Centro de ayuda', fr: 'Centre d’aide' },
  'Araştırma': { en: 'Research', zh: '研究', hi: 'शोध', es: 'Investigación', fr: 'Recherche' },
  'Akademi': { en: 'Academia', zh: '学术', hi: 'अकादमिक', es: 'Academia', fr: 'Académique' },
  'İş İlanları': { en: 'Jobs', zh: '职位', hi: 'नौकरियाँ', es: 'Empleos', fr: 'Offres' },
  'İlan Türü': { en: 'Listing Type', zh: '类型', hi: 'प्रकार', es: 'Tipo', fr: 'Type' },
  'Alan': { en: 'Field', zh: '领域', hi: 'क्षेत्र', es: 'Área', fr: 'Domaine' },
  'Tür': { en: 'Type', zh: '类别', hi: 'प्रकार', es: 'Tipo', fr: 'Catégorie' },
  'Doğrulanmış': { en: 'Verified', zh: '已验证', hi: 'सत्यापित', es: 'Verificado', fr: 'Vérifié' },
  'Doğrulama bekliyor': { en: 'Pending verification', zh: '待审核', hi: 'सत्यापन लंबित', es: 'Pendiente de verificación', fr: 'En attente' },
  'Fırsat Açıklaması': { en: 'Opportunity Description', zh: '机会描述', hi: 'अवसर विवरण', es: 'Descripción', fr: 'Description' },
  'Kurum Hakkında': { en: 'About Institution', zh: '机构简介', hi: 'संस्थान के बारे में', es: 'Sobre la institución', fr: 'À propos de l’institution' },
  'Laboratuvar': { en: 'Laboratory', zh: '实验室', hi: 'प्रयोगशाला', es: 'Laboratorio', fr: 'Laboratoire' },
  'Resmi ilanı aç': { en: 'Open official listing', zh: '打开官方职位', hi: 'आधिकारिक पृष्ठ खोलें', es: 'Abrir oferta oficial', fr: 'Voir l’offre officielle' },
  'Akademik ilan ver': { en: 'Post academic opportunity', zh: '发布学术职位', hi: 'शैक्षणिक अवसर जोड़ें', es: 'Publicar oportunidad', fr: 'Publier une offre' },
  'Araştırma Başvurularım': { en: 'My Research Applications', zh: '我的研究申请', hi: 'मेरे शोध आवेदन', es: 'Mis postulaciones de investigación', fr: 'Mes candidatures recherche' },
  'Araştırma Profilim': { en: 'My Research Profile', zh: '我的研究资料', hi: 'मेरी शोध प्रोफ़ाइल', es: 'Mi perfil de investigación', fr: 'Mon profil recherche' },
  'Fırsatlara dön': { en: 'Back to opportunities', zh: '返回机会列表', hi: 'अवसरों पर लौटें', es: 'Volver a oportunidades', fr: 'Retour aux opportunités' },
  'Mülakat Takvimi': { en: 'Interview Calendar', zh: '面试日程', hi: 'साक्षात्कार कैलेंडर', es: 'Calendario de entrevistas', fr: 'Calendrier des entretiens' },
  'JoBot': { en: 'JoBot', zh: 'JoBot', hi: 'JoBot', es: 'JoBot', fr: 'JoBot' },
  "JoBot'u aç": { en: 'Open JoBot', zh: '打开 JoBot', hi: 'JoBot खोलें', es: 'Abrir JoBot', fr: 'Ouvrir JoBot' },
  'Şirket profili': { en: 'Company profile', zh: '公司资料', hi: 'कंपनी प्रोफ़ाइल', es: 'Perfil de empresa', fr: 'Profil d’entreprise' },
  'Adayların ilan detayından göreceği işyeri bilgisi.': { en: 'Company details visible to candidates on job pages.', zh: '求职者在职位详情页看到的公司信息。', hi: 'नौकरी पृष्ठों पर उम्मीदवारों को दिखने वाला कंपनी विवरण।', es: 'Detalles de la empresa visibles en las ofertas.', fr: 'Informations sur l’entreprise visibles sur les offres.' },
  'Web sitesi': { en: 'Website', zh: '网站', hi: 'वेबसाइट', es: 'Sitio web', fr: 'Site web' },
  'İşyeri hakkında': { en: 'About company', zh: '公司简介', hi: 'कंपनी के बारे में', es: 'Sobre la empresa', fr: 'À propos de l’entreprise' },
  'Analitik': { en: 'Analytics', zh: '数据分析', hi: 'विश्लेषण', es: 'Analítica', fr: 'Analytique' },
  'Admin': { en: 'Admin', zh: '管理', hi: 'एडमिन', es: 'Admin', fr: 'Admin' },
  'Yasal metinler': { en: 'Legal documents', zh: '法律文件', hi: 'कानूनी दस्तावेज़', es: 'Documentos legales', fr: 'Mentions légales' }
};

const PATTERN_TRANSLATIONS = [
  {
    regex: /^(\d+)\s+konuşma$/,
    format: (n, loc) => ({ en: `${n} conversations`, zh: `${n} 个对话`, hi: `${n} बातचीत`, es: `${n} conversaciones`, fr: `${n} conversations` }[loc])
  },
  {
    regex: /^(\d+)\s+ilan$/,
    format: (n, loc) => ({ en: `${n} jobs`, zh: `${n} 个职位`, hi: `${n} नौकरियाँ`, es: `${n} empleos`, fr: `${n} offres` }[loc])
  },
  {
    regex: /^Not:\s*(.+)$/,
    format: (g, loc) => ({ en: `GPA: ${g}`, zh: `绩点：${g}`, hi: `GPA: ${g}`, es: `Nota: ${g}`, fr: `Moyenne : ${g}` }[loc])
  },
  {
    regex: /^Hoş geldin,\s*(.+)$/,
    format: (name, loc) => ({ en: `Welcome, ${name}`, zh: `欢迎，${name}`, hi: `स्वागत है, ${name}`, es: `Bienvenido, ${name}`, fr: `Bienvenue, ${name}` }[loc])
  },
  {
    regex: /^Tekrar gönder \((\d+)s\)$/,
    format: (s, loc) => ({ en: `Resend (${s}s)`, zh: `重新发送 (${s}秒)`, hi: `पुनः भेजें (${s}s)`, es: `Reenviar (${s}s)`, fr: `Renvoyer (${s}s)` }[loc])
  }
];

const originalTextMap = new WeakMap();
const originalAttrMap = new WeakMap();
const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA']);

let activeLocale = 'tr';
let observer = null;
let isApplying = false;
let pendingTimer = null;

function lookupTranslation(raw, loc) {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  const direct = UI_TRANSLATIONS[trimmed]?.[loc];
  if (direct) return direct;
  for (const { regex, format } of PATTERN_TRANSLATIONS) {
    const match = trimmed.match(regex);
    if (match) return format(match[1], loc);
  }
  return null;
}

function translateTextNode(node, loc) {
  const parentTag = node.parentElement?.tagName;
  if (parentTag && SKIP_TAGS.has(parentTag)) return;
  if (node.parentElement?.closest('[data-no-translate]')) return;

  if (!originalTextMap.has(node)) {
    const val = node.nodeValue || '';
    if (!lookupTranslation(val, 'en')) return;
    originalTextMap.set(node, val);
  }

  const original = originalTextMap.get(node);
  if (loc === 'tr') {
    if (node.nodeValue !== original) node.nodeValue = original;
    return;
  }

  const translated = lookupTranslation(original, loc);
  if (!translated) return;
  const leading = original.match(/^\s*/)?.[0] || '';
  const trailing = original.match(/\s*$/)?.[0] || '';
  const nextVal = `${leading}${translated}${trailing}`;
  if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
}

function translateElementAttrs(el, loc) {
  if (el.closest?.('[data-no-translate]')) return;
  let map = originalAttrMap.get(el);

  for (const attr of ATTRS) {
    const current = el.getAttribute(attr);
    if (!current && (!map || !(attr in map))) continue;

    if (!map) {
      map = {};
      originalAttrMap.set(el, map);
    }
    if (!(attr in map) && current && lookupTranslation(current, 'en')) {
      map[attr] = current;
    }
    if (!(attr in map)) continue;

    const original = map[attr];
    if (loc === 'tr') {
      if (current !== original) el.setAttribute(attr, original);
      continue;
    }
    const translated = lookupTranslation(original, loc);
    if (translated && current !== translated) {
      el.setAttribute(attr, translated);
    }
  }
}

function applyToRoot(root, loc) {
  if (!root || typeof document === 'undefined') return;
  isApplying = true;
  try {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let current = walker.currentNode;
    while (current) {
      if (current.nodeType === Node.TEXT_NODE) {
        translateTextNode(current, loc);
      } else if (current.nodeType === Node.ELEMENT_NODE) {
        translateElementAttrs(current, loc);
      }
      current = walker.nextNode();
    }
  } finally {
    isApplying = false;
  }
}

function ensureObserver() {
  if (observer || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
  observer = new MutationObserver(() => {
    if (isApplying || activeLocale === 'tr') return;
    if (pendingTimer) return;
    pendingTimer = window.requestAnimationFrame(() => {
      pendingTimer = null;
      if (document.body) applyToRoot(document.body, activeLocale);
    });
  });
  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS
    });
  }
}

export function applyDomLocale(loc) {
  activeLocale = loc || 'tr';
  if (typeof document === 'undefined') return;
  const run = () => {
    ensureObserver();
    if (document.body) applyToRoot(document.body, activeLocale);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    window.requestAnimationFrame(run);
  }
}
