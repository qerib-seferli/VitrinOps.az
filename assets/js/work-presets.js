// Role-based starting points. The branch manager assigns actual people before saving.
export const presets = [
  { name:'Mağazanın açılışı', steps:[
    ['Mağazanı aç','Qapı, işıqlar və avadanlıq yoxlanıb',10,'Növbə administratoru'],
    ['Kassanı təhvil ver','Kassa hazırdır və kassir qəbul edib',10,'Növbə administratoru',[0],'Kassir'],
    ['Heyəti və şöbələri yoxla','Davamiyyət və açılışa hazırlıq yoxlanıb',10,'Mağaza müdiri',[0]],
  ]},
  { name:'Göyərti · mal qəbulundan vitrinə', steps:[
    ['Məhsulu yoxla və anbara təhvil ver','Keyfiyyət və qaiməyə uyğunluq yoxlanıb',15,'Mal qəbul edən',[],'Anbardar'],
    ['Qaiməni təhvil ver','Qaimə sənəd məsuluna çatıb',5,'Mal qəbul edən',[],'Sənəd məsulu'],
    ['Məhsulu vitrin üçün hazırla','Mal çeşidlənib və satıcıya təhvil verilib',10,'Anbardar',[0],'Satıcı'],
    ['Göyərtini vitrinə düz','Düzülüş, təmizlik və qiymət etiketi qaydasındadır',10,'Satıcı',[2],null,'Mağaza müdiri'],
  ]},
  { name:'Meyvə-tərəvəz vitrin yoxlaması', steps:[
    ['Göyərtinin görünüşünü yoxla','Bir vitrində məhsulun görünüşü və düzülüşü qaydasındadır',15,'Meyvə-tərəvəz əməkdaşı'],
    ['Yararsız məhsulu ayır','Solmuş və yararsız məhsullar ayrılıb',10,'Meyvə-tərəvəz əməkdaşı',[0]],
    ['Vitrini tamamla','Vitrin doldurulub, etiketlər yerindədir',10,'Meyvə-tərəvəz əməkdaşı',[1],null,'Mağaza müdiri'],
  ]},
  { name:'Ət şöbəsinin hazırlığı', steps:[
    ['Avadanlığı və vitrini yoxla','Avadanlıq işləyir, vitrin təmizdir',10,'Ət şöbəsi əməkdaşı'],
    ['Əti hazırla və yerləşdir','Görünüş və etiketlər yoxlanıb',20,'Ət şöbəsi əməkdaşı',[0]],
  ]},
  { name:'Qastronom vitrini', steps:[
    ['Qastronom vitrininə bax','Vitrin və avadanlıq hazırdır',10,'Qastronom əməkdaşı'],
    ['Məhsulu qablaşdır və etiketlə','Qablaşdırma, etiket və tarix yoxlanıb',15,'Qastronom əməkdaşı',[0]],
  ]},
  { name:'Çörək vitrini', steps:[
    ['Çörəyi qəbul et','Görünüş və təzəlik yoxlanıb',10,'Çörək şöbəsi əməkdaşı'],
    ['Vitrini doldur','Məhsul çeşid üzrə düzülüb',10,'Çörək şöbəsi əməkdaşı',[0]],
  ]},
  { name:'Şöbənin bağlanışı', steps:[
    ['Şöbəni təhvil ver','Açıq işlər, məhsul vəziyyəti və səliqə yoxlanıb',10,'Şöbə məsulu',[],'Növbə administratoru'],
    ['Bağlanış təmizliyini tamamla','Zona təmizdir',15,'Təmizlik əməkdaşı',[0]],
    ['Kassanı təhvil ver','Kassa təhvili tamamlanıb',10,'Kassir',[],'Növbə administratoru'],
    ['Günsonu yoxlamasını bitir','Təhvillər yoxlanıb, açıq işlər müəyyən edilib',10,'Mağaza müdiri',[1,2]],
  ]},
];

presets.push(
  {name:'Kiçik mağaza · Gündəlik açılış',steps:[
    ['Mağazanı işə hazırla','İşıqlar, vitrin və kassa hazırdır',10,'Satıcı'],
    ['Qiymətləri yoxla','Etiketlər məhsula uyğundur',10,'Satıcı',[0]],
  ]},
  {name:'Kiçik mağaza · Günsonu',steps:[
    ['Vitrini yığışdır','Məhsullar saxlanma qaydasına uyğun yerləşdirilib',12,'Satıcı'],
    ['Kassanı yoxla','Günsonu yekunu qeydə alınıb',10,'Kassir',[0]],
  ]},
  {name:'Orta mağaza · Təzə məhsul qəbulu',steps:[
    ['Miqdar və keyfiyyəti yoxla','Miqdar qaiməyə uyğundur, zədə qeyd edilib',12,'Mal qəbul edən',[],'Anbardar'],
    ['Soyuq saxlanmanı təşkil et','Temperatur və tarix etiketləri yoxlanıb',10,'Anbardar',[0]],
    ['Vitrini doldur','Əvvəl daxil olan məhsul öndədir',15,'Satıcı',[1]],
  ]},
  {name:'Orta mağaza · Stok dəqiqləşdirməsi',steps:[
    ['Seçilmiş malları say','Faktiki miqdar yazılıb',20,'Anbardar'],
    ['Fərqi yoxla','Sayım fərqi yenidən yoxlanıb',10,'Mağaza müdiri',[0]],
  ]},
  {name:'Böyük mağaza · Şöbələr üzrə açılış',steps:[
    ['Təhlükəsizlik və avadanlığı yoxla','Giriş və avadanlıq qaydasındadır',15,'Növbə administratoru'],
    ['Kassa hazırlığını təsdiqlə','Kassa və terminal hazırdır',10,'Kassir',[0]],
    ['Məhsul hazır olmasını yoxla','Vitrin və qiymətlər yoxlanıb',20,'Şöbə məsulu',[0]],
    ['Açılışı yekunlaşdır','Hazırlıq yoxlamaları tamamlanıb',8,'Mağaza müdiri',[1,2]],
  ]},
  {name:'Böyük mağaza · Uyğunsuzluğun araşdırılması',steps:[
    ['Məhsulu ayır və qeydə al','Uyğunsuz partiya satışdan ayrılıb',10,'Şöbə məsulu'],
    ['Qaimə və qalığı yoxla','Sənədlər partiya ilə tutuşdurulub',20,'Anbardar',[0]],
    ['Qərarı qeyd et','Cavabdeh və növbəti əməliyyat müəyyən edilib',10,'Mağaza müdiri',[1]],
  ]},
);
