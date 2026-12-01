from app.database import supabase

if supabase:
    print("PackPilot connected to Supabase successfully!")
else:
    print("Supabase connection failed!")