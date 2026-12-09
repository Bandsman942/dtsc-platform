export type CatalogSearchItem={code:string;providerCode:string;profileCodes:string[];status:string;costKnown:boolean;credentialConfigured:boolean};
export type CatalogFilters={query:string;provider:string;cost:"all"|"known"|"unknown"};
const normalize=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
export function filterAiCatalog<T extends CatalogSearchItem>(models:readonly T[],filters:CatalogFilters):T[]{
 const words=normalize(filters.query).split(/\s+/).filter(Boolean);
 return models.filter(m=>(!filters.provider||m.providerCode===filters.provider)&&(filters.cost==="all"||m.costKnown===(filters.cost==="known"))&&words.every(word=>normalize([m.code,m.providerCode,m.status,...m.profileCodes].join(" ")).includes(word)));
}
