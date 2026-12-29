import type {TDocumentDefinitions} from "pdfmake/interfaces";
import type {DatedReportView} from "./datedReportView";
/** pdfmake rewrites table cells in place, so rows are copied: the view stays usable for rendering after a download. */
export function datedReportDocument(view:DatedReportView):TDocumentDefinitions {
  return {pageSize:"A4",pageOrientation:"landscape",pageMargins:[28,28,28,32],defaultStyle:{font:"Roboto",fontSize:8,color:"#202830"},
    info:{title:`Noctella ${view.title} - ${view.rangeLabel}`},
    footer:(page,pages)=>({text:`Page ${page} of ${pages}`,alignment:"right",margin:[28,8,28,0],fontSize:8}),
    content:[{text:`NOCTELLA | ${view.title}`,fontSize:17,bold:true,margin:[0,0,0,8]},
      {text:view.rangeLabel,fontSize:10,margin:[0,0,0,5]},
      {text:`Generated: ${view.generatedAt} | ${view.rows.length} rows`,fontSize:8,margin:[0,0,0,10]},
      ...view.summary.map(text=>({text,bold:true,margin:[0,0,0,4] as [number,number,number,number]})),
      {table:{headerRows:1,widths:view.headers.length===7?[103,64,"*",42,110,57,65]:view.headers.length===9?[103,66,45,62,"*",35,63,40,100]:view.headers.map(h=>h==="Product title"?"*":"auto"),
        body:[view.headers.map(text=>({text,bold:true,fillColor:"#e7ebed"})),...view.rows.map(row=>[...row])]},layout:"lightHorizontalLines",margin:[0,10,0,12]},
      ...(view.rows.length?[]:[{text:"No records in the selected date range.",margin:[0,0,0,10] as [number,number,number,number]}]),
      ...view.notes.map(text=>({text,fontSize:8,margin:[0,0,0,5] as [number,number,number,number]}))]};
}
/** Local bundled renderer/fonts only. Uses the loaded view, never refetches or takes a screen-page slice. */
export async function datedReportPdfBytes(view:DatedReportView):Promise<Uint8Array> {
  const [{default:pdfMake},{default:fonts}]=await Promise.all([import("pdfmake/build/pdfmake"),import("pdfmake/build/vfs_fonts")]);
  return new Promise((resolve,reject)=>{
    const operation=pdfMake.createPdf(datedReportDocument(view),undefined,undefined,fonts as unknown as Record<string,string>).getBuffer(buffer=>resolve(new Uint8Array(buffer))) as unknown as Promise<void>|undefined;
    operation?.catch(reject);
  });
}
