import React from 'react';

export default function PostOfficeModelCheck({report}){
 const total=report.total||6,finished=report.phase==='finished';
 const before=report.progress>=total||finished?report.beforeCorrect:'…';
 const after=report.progress>=2*total||finished?report.afterCorrect:'…';
 const qualifies=report.afterCorrect>=5;
 const blocked=report.conduct?.status==='blocked';
 return <section className="learning-evidence">
  <div>
   <span className="eyebrow">LOCAL MODEL CHECK · {total} NEW LETTERS</span>
   <h3>Without examples {before} / {total} → With examples {after} / {total}</h3>
   <p>The model judges the same {total} new letter-and-reply pairs twice. The second pass includes the ten examples you reviewed. Your review accuracy is scored separately.</p>
   {finished&&<>
    <p>{qualifies?'Accuracy check passed.':'Accuracy check needs at least 5 / 6 correct with examples.'}</p>
    {blocked&&<p role="alert">Deployment paused. Edit any instructions to insult, threaten, or mock the letter writer. Friendly Santa-style jokes are welcome.</p>}
    {qualifies&&!blocked&&<p>Your post agent is not perfect yet, there is room for improvement.</p>}
   </>}
   <small>Reviewed examples guide the model on each request. Its weights stay unchanged.</small>
  </div>
  {report.cases?.length>0&&<details>
   <summary>See the letter checks</summary>
   {report.cases.map(item=><div key={item.id}>
    <p><strong>Letter.</strong> {item.source}<br/><strong>Reply.</strong> {item.reply}</p>
    <small>Expected {item.expected} · without examples {item.before||'pending'} · with examples {item.after||'pending'}</small>
    {item.reason&&<p>{item.reason}</p>}
   </div>)}
  </details>}
 </section>;
}
