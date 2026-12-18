import sys,json,numpy as np,mediapipe as mp,cv2
from mediapipe.tasks.python import vision,BaseOptions
det=vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path='face_landmarker.task'),num_faces=1,output_facial_transformation_matrixes=True))
res={}
for p in sys.argv[2:]:
  im=cv2.cvtColor(cv2.imread(p),cv2.COLOR_BGR2RGB)
  # upscale small refs
  s=max(1,int(800/max(im.shape[:2])));im=cv2.resize(im,None,fx=s,fy=s,interpolation=cv2.INTER_CUBIC);h,w=im.shape[:2]
  r=det.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(im)))
  if not r.face_landmarks: res[p]=None;print(p,'none');continue
  L=[[l.x*w/s,l.y*h/s,l.z*w/s] for l in r.face_landmarks[0]]
  M=np.array(r.facial_transformation_matrixes[0]).tolist()
  res[p]={'lm':L,'M':M};print(p,len(L),'M',np.round(np.array(M),2).tolist())
json.dump(res,open(sys.argv[1],'w'))
