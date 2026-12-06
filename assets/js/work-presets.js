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
