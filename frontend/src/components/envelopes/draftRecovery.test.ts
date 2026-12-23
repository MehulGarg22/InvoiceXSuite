import {PDF_READER_VERSION,unreadablePdfPages} from './draftRecovery';
import {blankAddress,type Recipient,type Source,type SourcePage} from './model';

const blank:Recipient={id:'blank',address:blankAddress(),raw:'',second:'',approved:false,checked:false,excluded:false,keepBoth:false,copies:1,phoneReviewed:false};
const page=(number:number,entry:Recipient):SourcePage=>({number,issue:'No clear address block or directory table.',recipients:[entry],excluded:false});

test('only retries untouched blank pages from an older PDF import',()=>{
  const source:Source={id:'pdf',file:new File(['synthetic'],'directory.pdf',{type:'application/pdf'}),hash:'synthetic',status:'ready',excluded:false,
    pages:[page(1,blank),page(2,{...blank,address:{...blank.address,phones:'01234567890'}}),page(3,{...blank,approved:true}),page(4,{...blank,excluded:true})]};
  expect(unreadablePdfPages(source).map(item=>item.number)).toEqual([1]);
  expect(unreadablePdfPages({...source,pdfReaderVersion:PDF_READER_VERSION})).toEqual([]);
  expect(unreadablePdfPages({...source,file:new File(['synthetic'],'directory.png',{type:'image/png'})})).toEqual([]);
});
