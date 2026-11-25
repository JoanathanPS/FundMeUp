-- Private bucket for proof documents. Students upload into a folder named
-- after their profile id; only the uploader and verifiers can read files.
insert into storage.buckets (id, name, public)
values ('proofs', 'proofs', false)
on conflict (id) do nothing;

create policy "students upload own proofs" on storage.objects for insert to authenticated
  with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = (public.current_profile()).id::text);

create policy "uploader and verifiers read proofs" on storage.objects for select to authenticated
  using (
    bucket_id = 'proofs'
    and ((storage.foldername(name))[1] = (public.current_profile()).id::text
         or (public.current_profile()).role = 'verifier')
  );

grant execute on function public.current_profile() to authenticated;
