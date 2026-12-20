"""PICKLEBALL REPLAY / Blender 5. Run in background with --factory-startup.
blender -b --factory-startup --python-exit-code 1 -P build_replay.py -- match.json -o match.blend
"""
import bpy, sys, json, argparse, os, bisect, math
from math import sin, cos, exp, pi, sqrt
from mathutils import Vector as V, Matrix
from pathlib import Path

cli=argparse.ArgumentParser()
cli.add_argument('input',type=Path)
cli.add_argument('-o','--output',required=True,type=Path)
cli.add_argument('--start',type=float,help='Seconds from the start of this analysis')
cli.add_argument('--end',type=float)
cli.add_argument('--speed',type=float)
cli.add_argument('--stills',type=Path)
cli.add_argument('--render',type=Path)
args=cli.parse_args(sys.argv[sys.argv.index('--')+1:])
data=json.loads(args.input.read_text(encoding='utf-8-sig'),parse_constant=lambda _:cli.error('Invalid coordinate'))
tracks=data['tracks']; poses=data.get('poses') or [[],[],[],[]]
nodes=data.get('ball') or []
if len(tracks)!=4 or len(poses)!=4 or not all(isinstance(v,list) for v in tracks):cli.error('Expected Pickleball Replay 2 x 2 export')
selection=data.get('blender') or {}
start=float(selection.get('start',0) if args.start is None else args.start)
end=min(float(data['dur']),float(selection.get('end',data['dur']) if args.end is None else args.end))
args.speed=float(selection.get('speed',.5) if args.speed is None else args.speed)
if args.speed not in (.25,.5,1.):cli.error('Use 0.25, 0.5 or 1 for playback speed')
if not (0<=start<end and args.speed>0 and math.isfinite(end/args.speed)):cli.error('Check the selected time range and speed')
if not any(any(start-.8<=v[0]<=end+.8 for v in rows) for rows in tracks):cli.error('Selected interval contains no player data')
if args.output.suffix.lower()!='.blend':cli.error('Expected a .blend destination')
for rows in [*tracks,*poses,nodes]:
 if any(a[0]>b[0] for a,b in zip(rows,rows[1:])):cli.error('Unsorted tracking data')
events=[e for e in data.get('events',[]) if len(e)>4 and e[4]]
if data.get('example'):events=[[v[0],v[1],'Удар',True,True] for v in data.get('hits',[])]
FPS=30; last=1+math.ceil((end-start)*FPS/args.speed-.0001); Z=V((0,0,1))
width=3.048;length=6.7056;kitchen=2.1336
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; sc.name='PICKLEBALL REPLAY  /  REPLAY'
sc.frame_start=1;sc.frame_end=last;sc.render.fps=FPS
sc.render.resolution_x=1440;sc.render.resolution_y=810;sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGB'
sc.render.image_settings.compression=14
sc.render.engine='BLENDER_WORKBENCH'
sc.display.render_aa='8';sc.display.viewport_aa='FXAA'
sc.view_settings.view_transform='Standard';sc.view_settings.exposure=.48
shade=sc.display.shading
shade.light='STUDIO';shade.color_type='MATERIAL';shade.show_specular_highlight=True
shade.show_cavity=True;shade.cavity_type='WORLD';shade.curvature_ridge_factor=.55;shade.curvature_valley_factor=.65
shade.show_object_outline=False;shade.show_shadows=False
sc.world=bpy.data.worlds.new('Ночь');sc.world.color=(.009,.018,.035)
sc['Матч']=data.get('title','Pickleball Replay');sc['Начало исходника (с)']=start+data.get('offset',0)
sc['Скорость']=args.speed;sc['Источник']=data.get('source',args.input.name)
sc['Ограничения']='Оценка по одной камере. При отсутствии поз используется модель движений. Пропуски в треках скрыты.'
def collection(name):
 col=bpy.data.collections.new(name);sc.collection.children.link(col);return col
def rgb(h):
 return tuple((int(h[i:i+2],16)/255)**2.2 for i in (0,2,4))
def material(h):
 if h in bpy.data.materials:return bpy.data.materials[h]
 m=bpy.data.materials.new(h);m.diffuse_color=(*rgb(h),1);m.roughness=.76
 return m
def obj(name,mesh,col,colour=None):
 o=bpy.data.objects.new(name,mesh);col.objects.link(o)
 if colour:o.data.materials.append(material(colour))
 o.rotation_mode='QUATERNION';return o
def meshobj(name,pts,faces,col,c,smooth=False):
 m=bpy.data.meshes.new(name);m.from_pydata(pts,[],faces);m.update()
 if smooth:
  for p in m.polygons:p.use_smooth=True
 return obj(name,m,col,c)
def box(name,xyz,size,c,col):
 x,y,z=[f/2 for f in size]
 o=meshobj(name,[(i*x,j*y,k*z) for k in (-1,1) for j in (-1,1) for i in (-1,1)],[(0,2,3,1),(4,5,7,6),(0,1,5,4),(1,3,7,5),(2,6,7,3),(0,4,6,2)],col,c)
 o.location=xyz;return o
def rings(name,profile,c,col,n=16):
 pts=[];faces=[]
 for h,rx,ry in profile:
  pts.extend((rx*cos(2*pi*k/n),ry*sin(2*pi*k/n),h) for k in range(n))
 for j in range(1,len(profile)):
  for k in range(n):
   a=(j-1)*n+k;b=(j-1)*n+(k+1)%n
   faces.append((a,b,b+n,a+n))
 faces.extend([tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))])
 return meshobj(name,pts,faces,col,c,True)
def sphere(name,scale,c,col,n=16):
 o=rings(name,[(sin(z*pi/12),cos(z*pi/12),cos(z*pi/12)) for z in range(-6,7)],c,col,n)
 o.scale=scale;return o
def tube(name,a,b,r,c,col):
 o=rings(name,[(0,r,r),(1,r,r)],c,col,10);u=V(b)-V(a)
 o.location=a;o.scale.z=u.length;o.rotation_quaternion=u.to_track_quat('Z','Y');return o
def textfloor(name,txt,x,y,size,rot,c):
 curve=bpy.data.curves.new(name,'FONT');curve.body=txt;curve.align_x='CENTER';curve.align_y='CENTER'
 curve.size=size;curve.space_character=1.22
 o=obj(name,curve,arena,c);o.location=(x,y,.006);o.rotation_quaternion=Matrix.Rotation(rot,3,'Z').to_quaternion()
def unit(p,alt=Z):return p.normalized() if p.length>.0001 else alt.copy()
def axes(z,x):
 z=unit(z);y=unit(z.cross(x),V((0,1,0)));return Matrix((unit(y.cross(z)),y,z)).transposed().to_quaternion()
def clock(t):return '%02d:%05.2f'%(t//60,t%60)
arena=collection('01   /   Корт · метры')
box('Зал',(0,0,-.10),(120,120,.1),'101c2b',arena)
box('Помост',(0,0,-.047),(11.2,21.3,.09),'203747',arena)
box('Периметр',(0,0,-.02),(10.88,20.98,.038),'28475b',arena)
for s in (-1,1):
 box('Поле подачи',(0,s*(length+kitchen)/2,.0002),(width*2,length-kitchen,.001),'256799',arena)
 box('Кухня',(0,s*kitchen/2,.0002),(width*2,kitchen,.001),'28888c',arena)
 box('Задняя линия',(0,s*(length-.025),.002),(width*2,.05,.003),'e6f4f9',arena)
 box('Боковая линия',(s*(width-.025),0,.002),(.05,length*2,.003),'e6f4f9',arena)
 box('Линия кухни',(0,s*kitchen,.002),(width*2,.05,.003),'e6f4f9',arena)
 box('Центр',(0,s*(length+kitchen)/2,.002),(.05,length-kitchen,.003),'e6f4f9',arena)
 box('Борт',(s*5.5,0,.012),(.043,20.95,.015),'52bdd0' if s<0 else 'f7a475',arena)
 textfloor('Логотип','LONG  HUY',s*4.47,0,.38,s*pi/2,'82aabc')
 for k in range(-9,10):
  if abs(k)>2:box('Шкала',(s*4.47,k,.004),(.28 if k%2==0 else .14,.019,.002),'567989',arena)
for s in (-1,1):
 tube('Стойка',(s*3.33,0,0),(s*3.33,0,.96),.045,'152638',arena)
 box('Опора',(s*3.33,0,.024),(.24,.48,.046),'182638',arena)
 box('Метка',(s*3.33,0,.91),(.093,.093,.043),'dbff56',arena)
def netz(x):return .864+.05*(x/3.33)**2
for k in range(95):
 x=-3.33+6.66*k/94
 tube('Сетка / основа',(x,0,.036),(x,0,netz(x)-.023),.0042,'142332',arena)
for j in range(13):
 for k in range(6):
  x=-3.33+6.66*k/6;y=x+6.66/6
  tube('Тесьма' if j==12 else 'Сетка / уток',(x,0,.04+(netz(x)-.062)*j/12),(y,0,.04+(netz(y)-.062)*j/12),.022 if j==12 else .0043,'f7f8f0' if j==12 else '142332',arena)
def sample(rows,t,gap):
 if not rows:return None
 j=bisect.bisect_left(rows,t,key=lambda p:p[0])
 if j<len(rows) and abs(rows[j][0]-t)<.00001:return rows[j][1:]
 if not j or j>=len(rows):return None
 a,b=rows[j-1],rows[j];d=b[0]-a[0]
 if not 0<d<=gap:return None
 return [u+(v-u)*(t-a[0])/d for u,v in zip(a[1:],b[1:])]
def at(i,t):
 row=sample(tracks[i],max(0,min(data['dur'],t)),.81 if not data.get('example') else 2)
 if not row or (len(row)>2 and row[2]==0):return None
 return V((row[0],-row[1],0))
def point(n):return V((n[1],-n[2],n[3]))
def ball(t):
 if not nodes:return None
 j=bisect.bisect_left(nodes,t,key=lambda p:p[0])
 if j<len(nodes) and abs(t-nodes[j][0])<1e-5:return point(nodes[j])
 if not j or j>=len(nodes):return None
 a,b=nodes[j-1],nodes[j];dt=b[0]-a[0]
 if not .008<dt<=2.5:return None
 if not data.get('example') and ((a[3]>.045 and b[3]>.045 and a[2]*b[2]>=0) or max(a[3],b[3])<=.045):return None
 def setting(key,default):
  vals=data.get(key) or []
  return vals[j-1] if len(vals)>=j and vals[j-1] is not None else default
 d=min(.9,max(.03,setting('drag',.043*(point(b)-point(a)).length)))
 u=(t-a[0])/dt;q=math.expm1(-d*u)/math.expm1(-d)
 return point(a).lerp(point(b),q)+Z*(setting('flight',9.81)*dt*dt*(q-u)/d)
def keyed(o,p,f,q=None,scale=None):
 o.location=p;o.keyframe_insert('location',frame=f)
 if q is not None:
  if o.rotation_quaternion.dot(q)<0:q=-q
  o.rotation_quaternion=q;o.keyframe_insert('rotation_quaternion',frame=f)
 if scale is not None:o.scale=scale;o.keyframe_insert('scale',frame=f)
def visible(o,on,f):
 if o.get('shown')==on:return
 o['shown']=on;o.hide_render=not on;o.hide_viewport=not on
 for prop in ('hide_render','hide_viewport'):o.keyframe_insert(prop,frame=f)
def segment(o,a,b,f,r=V((1,0,0))):
 v=b-a;keyed(o,a,f,axes(v,r),(1,1,v.length))
def facing(i):return V((0,1 if i<2 else -1,0))
def generic(i,t,p):
 # Estimated body for exports with positions only; keep a planted foot during support.
 F=facing(i);R=F.cross(Z);legs=[];arms=[]
 phase=(t+.09*i)/.45
 speed=min(1,((at(i,t+.12) or p)-(at(i,t-.12) or p)).length/.85)
 hip=p+Z*(.876-.048*speed+.022*speed*sin(phase*4*pi));ch=hip+Z*.525+F*.17
 for k in range(2):
  s=k*2-1;u=phase+.5*k;v=u%1
  ta=t-v*.45
  a=at(i,ta+.115) or p;b=at(i,ta+.565) or p
  z=min(1,max(0,(v-.46)/.54));lift=min(.22,(a-b).length*.21)*sin(pi*z)
  foot=a.lerp(b,z*z*(3-2*z))+R*s*(.31-.165*speed)+Z*(.09+lift)
  thigh=hip+R*s*.11;knee=(thigh+foot)*.5+F*sqrt(max(.002,.449**2-(thigh-foot).length_squared/4))
  sh=ch+R*.20*s;el=sh+R*s*.065+F*(.125-.16*speed*sin(phase*2*pi)*s)-Z*.286
  wr=el+F*.277-R*s*.094+Z*.053
  legs.append([thigh,knee,foot]);arms.append([sh,el,wr])
 return [ch+Z*.22+F*.09]+[a[j] for j in range(3) for a in arms]+[a[j] for j in range(3) for a in legs]
def jointpose(i,t,p):
 row=sample(poses[i],t,.19)
 if not row or len(row)!=39:return generic(i,t,p)
 return [p+V((x,-y,z))*.01 for x,y,z in zip(row[0::3],row[1::3],row[2::3])]
class Player:
 def __init__(self,i):
  self.i=i;name=data['names'][i];col=collection('0%d   /   %s'%(i+2,name))
  self.col=col; self.d={}
  self.strikes=[e[0] for e in events if e[1]==i];self.side=0 if (data.get('hands') or [1]*4)[i]==-1 else 1
  skin=['c58563','ebaf82','cb916e','ad7252'][i];hair=['201d21','855331','372625','272526'][i]
  tee=data.get('blenderColors',['196984','30aece','f8bc65','cc5941'])[i]
  kit=['24273a','394359','192634','232838'][i];shoe=['151a26','fcf7ef','ecfdff','181e22'][i]
  accent='3ce0e8' if i<2 else 'ff9950'
  def orb(k,size,c):
   self.d[k]=sphere(k,size,c,col)
  def bone(k,pr,c):
   self.d[k]=rings(k,[(h,a,b) for h,a,b in pr],c,col)
  bone('Футболка',[(-.08,.151,.104),(0,.192,.128),(.18,.168,.115),(.43,.167,.114),(.78,.204,.137),(.94,.215,.125),(1.03,.177,.102),(1.1,.073,.076)],tee)
  bone('Ворот',[(0,.103,.097),(.8,.096,.094),(1,.086,.082)],accent)
  orb('Шорты',(.195,.148,.135),kit)
  orb('Голова',(.098,.112,.137),skin)
  orb('Волосы',(.104,.12,.087 if i!=1 else .072),hair)
  orb('Затылок',(.098,.082,.105),hair)
  orb('Нос',(.022,.036,.027),skin)
  bone('Шея',[(0,.07,.072),(1,.064,.067)],skin)
  orb('Тень',(.42,.21,.0025),'1f5267')
  for k in ['0','1']:
   orb('Ухо'+k,(.017,.026,.034),skin)
   orb('Глаз'+k,(.009,.009,.008),'362927')
   orb('Плечо'+k,(.089,.093,.082),tee)
   bone('Рукав'+k,[(-.09,.078,.082),(.2,.098,.09),(.93,.084,.082),(1,.081,.077)],tee)
   bone('Плечевая кость'+k,[(0,.064,.067),(.52,.073,.073),(.78,.055,.059),(1,.044,.048)],skin)
   orb('Локоть'+k,(.046,.046,.045),skin)
   bone('Предплечье'+k,[(0,.045,.048),(.27,.058,.055),(.72,.038,.039),(1,.032,.033)],skin)
   bone('Напульсник'+k,[(0,.04,.04),(1,.038,.038)],accent)
   orb('Кисть'+k,(.043,.046,.064),skin)
   bone('Бедро'+k,[(0,.095,.11),(.5,.094,.092),(.9,.066,.068),(1,.064,.063)],skin)
   bone('Штанина'+k,[(-.16,.101,.11),(.25,.118,.129),(.9,.111,.11),(1,.114,.112)],kit)
   bone('Кант'+k,[(0,.114,.113),(1,.115,.114)],accent)
   orb('Колено'+k,(.065,.065,.067),skin)
   bone('Голень'+k,[(0,.058,.055),(.26,.075,.072),(.52,.063,.058),(.84,.038,.036),(1,.037,.037)],skin)
   bone('Носок'+k,[(0,.049,.046),(.72,.041,.04),(1,.043,.045)],'f1f4ff' if i!=2 else '2b3741')
   orb('Кроссовка'+k,(.066,.139,.062),shoe)
   orb('Подошва'+k,(.071,.149,.024),'eef1e9')
   orb('Вставка'+k,(.069,.027,.026),accent)
  bone('Рукоять',[(0,.024,.024),(.11,.021,.021),(.95,.021,.021),(1,.037,.027)],'2d2f3c')
  pr=[(-.127,.025,.009),(-.074,.083,.009),(-.046,.094,.009),(.083,.097,.009),(.115,.084,.009),(.13,.055,.009)]
  self.d['Ракетка']=rings('Ракетка',pr,accent,col,12)
  self.d['Карбон']=rings('Карбон',[(z*.946,a*.937,.012) for z,a,b in pr],'151b29',col,12)
  self.shown=None
 def update(self,t,f):
  i=self.i;root=at(i,t);h=root is not None
  if h!=self.shown:
   for o in self.d.values():visible(o,h,f)
   self.shown=h
  if not h:return
  d=self.d;A=jointpose(i,t,root);F=facing(i);R=F.cross(Z)
  hip=(A[7]+A[8])*.5;ch=(A[1]+A[2])*.5;across=unit(A[2]-A[1],R);up=unit(ch-hip)
  quat=axes(up,across);p=A[0]-F*.048
  b=ball(t);look=F.copy()
  if b:
   v=b-p;look=unit(F+R*max(-1,min(1,v.dot(R)/max(1,abs(v.y))))+Z*max(-.38,min(.2,v.z/max(.6,v.length))))
  hd=axes(look.cross(R)*-1,R if abs(look.dot(R))>.999 else look.cross(Z))
  def place(k,xyz,q=None):keyed(d[k],xyz,f,q)
  def seg(k,x,y,r=R):segment(d[k],x,y,f,r)
  place('Тень',V((hip.x+.045,hip.y+.02,.009)))
  seg('Футболка',hip,ch,across);place('Шорты',hip-Z*.019,quat)
  seg('Шея',ch,p,across);seg('Ворот',ch+up*.035,ch+up*.061,across)
  place('Голова',p,hd);place('Волосы',p+hd@V((0,-.012,.077)),hd)
  place('Затылок',p+hd@V((0,-.047,.028)),hd);place('Нос',p+hd@V((0,.099,-.006)),hd)
  for k in range(2):
   j=str(k);s=k*2-1
   place('Ухо'+j,p+hd@V((.094*s,-.009,-.017)),hd)
   place('Глаз'+j,p+hd@V((.037*s,.102,.018)),hd)
   a,el,w=A[1+k],A[3+k],A[5+k];th,kn,an=A[7+k],A[9+k],A[11+k]
   an.z=max(an.z,.088)
   if k==self.side:
    nearest=min(self.strikes,key=lambda x:abs(x-t)) if self.strikes else None
    delta=t-nearest if nearest is not None else 999
    target=ball(nearest) if abs(delta)<.235 else None
    direction=unit((w-el).normalized()*.56+F*.34+R*(-s*.29)+Z*.61)
    if target is not None:
     effect=cos(pi*.5*delta/.235)**2
     if not poses[i]:
      dest=target-unit(target-a)*.28+Z*(delta*1.6)
      w=w.lerp(a+unit(dest-a)*min(.656,(dest-a).length),effect)
      el=a.lerp(w,.5)+unit(-Z+R*s*.55)*sqrt(max(.001,.33**2-(w-a).length_squared/4))
     aim=unit(target-w+Z*(delta*1.9)+F*(delta*1.6))
     direction=unit(direction.lerp(aim,effect),aim)
    normal=F
    if target is not None:
     pre=ball(nearest-.018);post=ball(nearest+.018)
     if post:normal=unit(post-target-((target-pre) if pre else V((0,0,0))),F)
     if normal.dot(F)<0:normal=-normal
     normal=unit(F.lerp(normal,effect),F)
    paddle=axes(direction,unit(normal.cross(direction),R))
    centre=w+direction*.28
    if target is not None:centre=centre.lerp(target-(paddle@V((0,.045,0))),effect)
    seg('Рукоять',w-direction*.065,centre-direction*.103)
    place('Ракетка',centre,paddle);place('Карбон',centre,paddle)
   place('Плечо'+j,a,quat);seg('Рукав'+j,a,a.lerp(el,.5))
   seg('Плечевая кость'+j,a,el);place('Локоть'+j,el);seg('Предплечье'+j,el,w)
   seg('Напульсник'+j,el.lerp(w,.76),el.lerp(w,.91));place('Кисть'+j,w,axes(w-el,R))
   seg('Штанина'+j,th,th.lerp(kn,.66));seg('Кант'+j,th.lerp(kn,.63),th.lerp(kn,.664))
   seg('Бедро'+j,th,kn);place('Колено'+j,kn);seg('Голень'+j,kn,an)
   seg('Носок'+j,kn.lerp(an,.72),an)
   toe=unit(F+R*(s*.24))
   if data.get('soles'):
    foot=sample(data['soles'][i][k],t,.145)
    if foot:toe=unit(V((foot[2],-foot[3],0)),F)
   shoe=axes(Z,toe.cross(Z));place('Кроссовка'+j,an+toe*.05-Z*.019,shoe)
   place('Подошва'+j,an+toe*.058-Z*.057,shoe);place('Вставка'+j,an+toe*.098-Z*.019,shoe)

players=[Player(i) for i in range(4)]
game=collection('06   /   Мяч и полёт')
lime='deff29'
core=sphere('Мяч · R 37 мм',(.037,)*3,lime,game,24)
halo=sphere('Контрастный маркер',(.061,)*3,lime,game,20)
shadow=sphere('Проекция мяча',(.083,.083,.003),'163846',game)
tail=[sphere('След %02d'%i,(.042*(1-i/22),)*3,'c4ef47' if i<9 else 'a7d466',game,10) for i in range(18)]
cams=collection('07   /   Камеры')
def camera(name,xyz,aim,lens,ortho=False):
 c=bpy.data.cameras.new(name);c.lens=lens;c.clip_start=.03;c.clip_end=200
 if ortho:c.type='ORTHO';c.ortho_scale=lens
 o=obj(name,c,cams);o.location=xyz;o.rotation_quaternion=(V(aim)-V(xyz)).to_track_quat('-Z','Y');return o
main=camera('01   /   Обзор',(15,-10,9),(0,0,0),36)
camera('02   /   Сверху',(0,0,24),(0,0,0),20,True).rotation_quaternion=Matrix.Rotation(pi/2,3,'Z').to_quaternion()
camera('03   /   Боковая',(17,0,3),(0,0,1),32)
camera('04   /   За ближней парой',(0,-14.3,5.7),(0,-.9,.65),27)
camera('05   /   У сетки',(7,-.8,1.9),(0,0,1),30)
sc.camera=main
def frame(t):return 1+(t-start)*FPS/args.speed
def tick(t,txt):
 if start<=t<=end:sc.timeline_markers.new(clock(t+data.get('offset',0))+'  '+txt,frame=round(frame(t)))
for event in data.get('events',[]):tick(event[0],str(event[2]))
for node in data.get('bounces',[]):tick(node[0],'Отскок')
if data.get('netStop'):tick(nodes[-1][0],'У сетки')
# Bake the motion into standard Blender curves. The resulting file needs no scripts or add-ons.
times={start,end}
for r in tracks+poses:
 times.update(v[0] for v in r if start<=v[0]<=end)
for hit in events:
 times.update(hit[0]+ds for ds in [-.16,-.08,-.033,0,.033,.08,.16] if start<=hit[0]+ds<=end)
if not all(poses):
 times.update(start+i/15 for i in range(1,math.ceil((end-start)*15)) if start+i/15<end)
# Force visibility keys on both sides of lost detections.
for r in tracks:
 for a,b in zip(r,r[1:]):
  if b[0]-a[0]>.81 and not data.get('example') and start<a[0]+.01<end:times.add(a[0]+.01)
for t in sorted({round(t,6) for t in times}):
 for person in players:person.update(t,frame(t))
for f in range(1,last+1):
 t=min(end,start+(f-1)*args.speed/FPS);u=(t-start)/(end-start)
 b=ball(t)
 for o in [core,halo,shadow]:visible(o,b is not None,f)
 if b is not None:
  keyed(core,b,f);keyed(halo,b,f);keyed(shadow,V((b.x,b.y,.014)),f)
 for k,o in enumerate(tail):
  a=ball(t-.008*(k+1)) if b is not None else None
  visible(o,a is not None,f)
  if a is not None:keyed(o,a,f)
 # Smooth reframing as the players approach the net.
 ease=lambda r:max(0,min(1,r))**2*(3-2*max(0,min(1,r)))
 z=ease((u-.34)/.52) if data.get('netStop') else 0
 eye=V((15.7-5.8*z,-8.4+5.25*u,10.4-4.6*z));aim=V((0,-.38+1.63*z,.60))
 keyed(main,eye,f,(aim-eye).to_track_quat('-Z','Y'))
# Preserve contacts between output frames. A single interpolated frame can miss a fast reversal.
for n in nodes:
 if not start<=n[0]<=end:continue
 f=frame(n[0]);b=point(n)
 for o in (core,halo,shadow):
  keyed(o,b if o!=shadow else V((b.x,b.y,.014)),f)
  for k in ('hide_viewport','hide_render'):
   setattr(o,k,False);o.keyframe_insert(k,frame=f)
   nxt=math.floor(f)+1
   if nxt<=last and ball(start+(nxt-1)*args.speed/FPS) is None:
    setattr(o,k,True);o.keyframe_insert(k,frame=nxt)
for ob in sc.objects:
 ad=ob.animation_data
 if ad and ad.action:
  for layer in ad.action.layers:
   for strip in layer.strips:
    for bag in strip.channelbags:
     for curve in bag.fcurves:
      if curve.data_path.startswith('hide'):continue
      for p in curve.keyframe_points:p.interpolation='LINEAR'
sc.frame_set(min(last,max(1,round(frame(start+(end-start)*(.78 if data.get('netStop') else .5))))))
for scr in bpy.data.screens:
 for area in scr.areas:
  if area.type=='VIEW_3D':
   view=area.spaces.active;view.region_3d.view_perspective='CAMERA';view.region_3d.view_camera_zoom=12
   view.overlay.show_overlays=False;view.shading.color_type='MATERIAL';view.shading.light='STUDIO'
bpy.context.preferences.filepaths.save_version=0
sc.render.filepath='//frames/'
bpy.ops.wm.save_as_mainfile(filepath=str(args.output.resolve()),compress=True)
def still(f,path):
 sc.frame_set(f);sc.render.filepath=str(path.resolve());bpy.ops.render.render(write_still=True)
if args.stills:
 args.stills.mkdir(parents=True,exist_ok=True)
 for u in [.18,.316,.563,.781,.882]:still(round(1+u*(last-1)),args.stills/f'view_{u}.png')
if args.render:
 args.render.mkdir(parents=True,exist_ok=True)
 sc.render.filepath=str(args.render.resolve())+'/frame_'
 bpy.ops.render.render(animation=True)
 sc.camera=bpy.data.objects['02   /   Сверху']
 sc.render.resolution_percentage=45
 sc.render.filepath=str(args.render.resolve())+'/over_'
 bpy.ops.render.render(animation=True)
